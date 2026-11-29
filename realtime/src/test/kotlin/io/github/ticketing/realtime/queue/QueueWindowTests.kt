package io.github.ticketing.realtime.queue

import io.github.ticketing.realtime.RealtimeIntegrationTestSupport
import kotlinx.coroutines.reactor.awaitSingle
import kotlinx.coroutines.test.runTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.http.MediaType
import org.springframework.test.web.reactive.server.WebTestClient
import java.time.Duration
import java.time.Instant

class QueueWindowTests(client: WebTestClient, redis: ReactiveStringRedisTemplate) : RealtimeIntegrationTestSupport(client, redis) {
    private val admin get() = clientFor(42).mutate().defaultHeader("X-Member-Role", "ADMIN").build()

    @Test
    fun `관리자는 적용 중인 기간을 저장하고 조회할 수 있다`() = runTest {
        val schedule = 7201L
        val path = "/api/v1/admin/queues/$schedule/window"
        val startsAt = now.minusSeconds(60)
        val endsAt = now.plusSeconds(120)
        prepareSchedule(schedule)

        put(path, startsAt, endsAt).expectStatus().isOk.expectBody()
            .jsonPath("$.startsAt").isEqualTo(startsAt.toString()).jsonPath("$.endsAt").isEqualTo(endsAt.toString())
        admin.get().uri(path).exchange().expectStatus().isOk.expectBody()
            .jsonPath("$.startsAt").isEqualTo(startsAt.toString()).jsonPath("$.endsAt").isEqualTo(endsAt.toString())

        val ttl = redis.getExpire("queue:window:{$schedule}").awaitSingle()
        assertThat(ttl).isBetween(Duration.ofDays(1).plusSeconds(115), Duration.ofDays(1).plusSeconds(120))

        val updatedEnd = endsAt.plusSeconds(60)
        put(path, startsAt, updatedEnd).expectStatus().isOk
        admin.get().uri(path).exchange().expectStatus().isOk.expectBody().jsonPath("$.endsAt").isEqualTo(updatedEnd.toString())
        repeat(2) { admin.delete().uri(path).exchange().expectStatus().isNoContent }
        admin.get().uri(path).exchange().expectStatus().isNotFound.expectBody().jsonPath("$.code").isEqualTo("QUEUE_WINDOW_NOT_FOUND")
    }

    @Test
    fun `회원 헤더가 필요하고 관리자만 기간을 조회할 수 있다`() {
        val path = "/api/v1/admin/queues/7201/window"

        client.get().uri(path).header("X-Member-Role", "ADMIN").exchange().expectStatus().isUnauthorized
        for (role in listOf("MEMBER", "ORGANIZER")) {
            clientFor(42).get().uri(path).header("X-Member-Role", role).exchange()
                .expectStatus().isForbidden.expectBody().jsonPath("$.code").isEqualTo("FORBIDDEN")
        }
    }

    @Test
    fun `종료 시각은 시작 시각보다 늦어야 하고 회차가 존재해야 한다`() = runTest {
        val schedule = 7202L
        val path = "/api/v1/admin/queues/$schedule/window"
        prepareSchedule(schedule)

        put(path, now, now).expectStatus().isBadRequest.expectBody().jsonPath("$.code").isEqualTo("INVALID_REQUEST_BODY")
        put("/api/v1/admin/queues/7203/window", now, now.plusSeconds(1)).expectStatus().isNotFound
            .expectBody().jsonPath("$.code").isEqualTo("SCHEDULE_NOT_FOUND")
    }

    private fun put(path: String, startsAt: Instant, endsAt: Instant) = admin.put().uri(path).contentType(MediaType.APPLICATION_JSON)
        .bodyValue(mapOf("startsAt" to startsAt.toString(), "endsAt" to endsAt.toString())).exchange()
}
