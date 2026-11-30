package io.github.ticketing.realtime.queue

import io.github.ticketing.realtime.RealtimeIntegrationTestSupport
import io.micrometer.core.instrument.MeterRegistry
import kotlinx.coroutines.reactor.awaitSingle
import kotlinx.coroutines.reactor.awaitSingleOrNull
import kotlinx.coroutines.test.runTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.test.web.reactive.server.WebTestClient
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

class QueueApiTests(
    client: WebTestClient,
    redis: ReactiveStringRedisTemplate,
    private val queue: QueueService,
    private val meters: MeterRegistry,
) : RealtimeIntegrationTestSupport(client, redis) {
    @Test
    fun `적용 기간을 지정하지 않은 회차는 대기열에 등록하지 않는다`() = runTest {
        val schedule = 7301L
        prepareSchedule(schedule)

        clientFor(1).post().uri("/api/v1/queues/$schedule/entries").exchange().expectStatus().isOk.expectBody()
            .jsonPath("$.status").isEqualTo("NOT_REQUIRED")

        assertThat(redis.hasKey(QueueKeys.waiting(schedule)).awaitSingle()).isFalse()
        assertThat(redis.hasKey(QueueKeys.seen(schedule)).awaitSingle()).isFalse()
        assertThat(redis.hasKey(QueueKeys.sequence(schedule)).awaitSingle()).isFalse()
    }

    @Test
    fun `등록 순서대로 순번을 부여하고 재등록하면 유지한다`() = runTest {
        val schedule = 101L
        prepareQueuedSchedule(schedule)
        val path = "/api/v1/queues/$schedule/entries"

        (1L..3L).forEach { member ->
            clientFor(member).post().uri(path).exchange().expectStatus().isOk.expectBody()
                .jsonPath("$.status").isEqualTo("WAITING").jsonPath("$.position").isEqualTo(member.toInt())
        }
        redis.opsForZSet().add(QueueKeys.seen(schedule), "2", 1.0).awaitSingle()
        clientFor(2).post().uri(path).exchange().expectStatus().isOk.expectBody().jsonPath("$.position").isEqualTo(2)
        assertThat(redis.opsForZSet().score(QueueKeys.seen(schedule), "2").awaitSingle()).isEqualTo(now.toEpochMilli().toDouble())
    }

    @Test
    fun `상태 조회는 순번과 마지막 신호를 갱신한다`() = runTest {
        val schedule = 102L
        prepareQueuedSchedule(schedule)
        val path = "/api/v1/queues/$schedule/entries"
        clientFor(1).post().uri(path).exchange().expectStatus().isOk
        redis.opsForZSet().add(QueueKeys.seen(schedule), "1", 1.0).awaitSingle()

        clientFor(1).get().uri("$path/me").exchange().expectStatus().isOk.expectBody().jsonPath("$.position").isEqualTo(1)
        assertThat(redis.opsForZSet().score(QueueKeys.seen(schedule), "1").awaitSingle()).isEqualTo(now.toEpochMilli().toDouble())
    }

    @Test
    fun `유효한 입장 토큰을 반환하고 없는 토큰은 정리한다`() = runTest {
        val schedule = 103L
        prepareQueuedSchedule(schedule)
        val path = "/api/v1/queues/$schedule/entries"
        val expiresAt = Instant.now().plusSeconds(600).truncatedTo(ChronoUnit.MILLIS)
        redis.opsForValue().set(QueueKeys.admitted(schedule, 1), "token", Duration.ofMinutes(10)).awaitSingle()
        redis.opsForHash<String, String>().put(QueueKeys.admission("token"), "memberId", "1").awaitSingle()
        redis.expireAt(QueueKeys.admission("token"), expiresAt).awaitSingle()

        clientFor(1).post().uri(path).exchange().expectStatus().isOk.expectBody()
            .jsonPath("$.status").isEqualTo("ADMITTED").jsonPath("$.admissionToken").isEqualTo("token")
            .jsonPath("$.expiresAt").isEqualTo(expiresAt.toString())
        clientFor(1).get().uri("$path/me").exchange().expectStatus().isOk.expectBody()
            .jsonPath("$.status").isEqualTo("ADMITTED").jsonPath("$.admissionToken").isEqualTo("token")
            .jsonPath("$.expiresAt").isEqualTo(expiresAt.toString())
        redis.delete(QueueKeys.admission("token")).awaitSingle()
        // 준비 유예(기본 5초)를 지난 조회 키만 기록 실패로 보고 정리한다. 방금 만든 키는 QueueRaceTests가 다룬다.
        redis.opsForValue().set(QueueKeys.admitted(schedule, 1), "token", Duration.ofMinutes(9)).awaitSingle()
        clientFor(
            1,
        ).get().uri("$path/me").exchange().expectStatus().isNotFound.expectBody().jsonPath("$.code").isEqualTo("QUEUE_ENTRY_NOT_FOUND")
        redis.opsForValue().set(QueueKeys.admitted(schedule, 1), "token", Duration.ofMinutes(9)).awaitSingle()
        clientFor(1).post().uri(path).exchange().expectStatus().isOk.expectBody()
            .jsonPath("$.status").isEqualTo("WAITING").jsonPath("$.position").isEqualTo(1)
        assertThat(redis.hasKey(QueueKeys.admitted(schedule, 1)).awaitSingle()).isFalse()
        assertThat(redis.opsForZSet().rank(QueueKeys.waiting(schedule), "1").awaitSingle()).isZero()
    }

    @Test
    fun `이탈은 멱등이고 뒤에 있던 순번이 당겨진다`() = runTest {
        val schedule = 104L
        prepareQueuedSchedule(schedule)
        val path = "/api/v1/queues/$schedule/entries"
        clientFor(1).post().uri(path).exchange().expectStatus().isOk
        clientFor(2).post().uri(path).exchange().expectStatus().isOk

        repeat(2) { clientFor(1).delete().uri("$path/me").exchange().expectStatus().isNoContent }
        clientFor(
            1,
        ).get().uri("$path/me").exchange().expectStatus().isNotFound.expectBody().jsonPath("$.code").isEqualTo("QUEUE_ENTRY_NOT_FOUND")
        clientFor(2).get().uri("$path/me").exchange().expectStatus().isOk.expectBody().jsonPath("$.position").isEqualTo(1)
    }

    @Test
    fun `이탈은 waiting과 seen을 함께 지우고 제거 수만큼 집계하며 재등록하면 둘 다 다시 생긴다`() = runTest {
        val schedule = 106L
        prepareQueuedSchedule(schedule)
        val path = "/api/v1/queues/$schedule/entries"
        clientFor(1).post().uri(path).exchange().expectStatus().isOk
        val explicit = meters.counter("queue.departure", "reason", "explicit")
        val before = explicit.count()

        queue.leave(schedule, 1)
        queue.leave(schedule, 1)

        assertThat(redis.opsForZSet().score(QueueKeys.waiting(schedule), "1").awaitSingleOrNull()).isNull()
        assertThat(redis.opsForZSet().score(QueueKeys.seen(schedule), "1").awaitSingleOrNull()).isNull()
        assertThat(explicit.count() - before).isEqualTo(1.0)

        clientFor(1).post().uri(path).exchange().expectStatus().isOk
        assertThat(redis.opsForZSet().score(QueueKeys.waiting(schedule), "1").awaitSingleOrNull()).isNotNull()
        assertThat(redis.opsForZSet().score(QueueKeys.seen(schedule), "1").awaitSingleOrNull()).isNotNull()
    }

    @Test
    fun `회차가 없거나 회원 헤더가 유효하지 않으면 오류를 반환한다`() {
        val path = "/api/v1/queues/105/entries"

        clientFor(1).post().uri(path).exchange().expectStatus().isNotFound.expectBody().jsonPath("$.code").isEqualTo("SCHEDULE_NOT_FOUND")
        clientFor(
            1,
        ).get().uri("$path/me").exchange().expectStatus().isNotFound.expectBody().jsonPath("$.code").isEqualTo("SCHEDULE_NOT_FOUND")
        client.post().uri(path).exchange().expectStatus().isUnauthorized.expectBody().jsonPath("$.code").isEqualTo("UNAUTHORIZED")
        client.post().uri(
            path,
        ).header("X-Member-Id", "bad").exchange().expectStatus().isUnauthorized.expectBody().jsonPath("$.code").isEqualTo("UNAUTHORIZED")
    }
}
