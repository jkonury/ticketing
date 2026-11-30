package io.github.ticketing.gateway.admission

import io.github.ticketing.gateway.GatewayIntegrationTestSupport
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.http.MediaType
import org.springframework.test.context.TestPropertySource
import org.springframework.test.context.bean.override.convention.TestBean
import org.springframework.test.web.reactive.server.WebTestClient
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

@TestPropertySource(properties = ["spring.data.redis.timeout=1s"])
class AdmissionTokenFilterTests(client: WebTestClient, private val redis: ReactiveStringRedisTemplate) :
    GatewayIntegrationTestSupport(client) {
    @TestBean(methodName = "fixedClock", enforceOverride = true)
    private lateinit var clock: Clock

    companion object {
        @JvmStatic
        fun fixedClock(): Clock = Clock.fixed(Instant.parse("2026-11-29T00:00:00Z"), ZoneOffset.UTC)
    }

    private fun window(scheduleId: Long, startsAt: Long, endsAt: Long) {
        val key = "queue:window:{$scheduleId}"
        redis.opsForHash<String, String>().putAll(key, mapOf("startsAt" to "$startsAt", "endsAt" to "$endsAt"))
            .then(redis.expire(key, Duration.ofMinutes(1))).block()
    }

    private fun admission(member: String = "42", schedule: String = "7"): String {
        val token = UUID.randomUUID().toString()
        val key = "queue:admission:$token"
        redis.opsForHash<String, String>().putAll(key, mapOf("memberId" to member, "scheduleId" to schedule))
            .then(redis.expire(key, Duration.ofMinutes(1))).block()
        return token
    }

    // 한도가 검증 필터보다 먼저 적용되므로 테스트마다 다른 회원을 써서 버킷을 공유하지 않는다
    private fun newMember(): String = UUID.randomUUID().mostSignificantBits.ushr(1).toString()

    private fun post(
        body: String,
        admission: String? = null,
        authenticated: Boolean = true,
        member: String = "42",
    ): WebTestClient.ResponseSpec = client.post().uri("/api/v1/bookings").contentType(MediaType.APPLICATION_JSON)
        .headers {
            if (authenticated) it.setBearerAuth(token(subject = member))
            if (admission != null) it.add("X-Admission-Token", admission)
        }.bodyValue(body).exchange()

    @Test
    fun `Redis 명령이 중단되면 토큰 유무와 관계없이 503을 반환한다`() {
        val member = newMember()
        val admission = admission(member)
        val body = """{"scheduleId":7,"seatIds":[1]}"""

        assertThat(redisCommand("CLIENT", "PAUSE", "15000", "ALL")).isEqualTo("OK")
        try {
            post(body, admission, member = member).expectStatus().isEqualTo(503)
                .expectBody().jsonPath("$.code").isEqualTo("QUEUE_POLICY_UNAVAILABLE")
            post(body, member = newMember()).expectStatus().isEqualTo(503)
                .expectBody().jsonPath("$.code").isEqualTo("QUEUE_POLICY_UNAVAILABLE")
        } finally {
            redisCommand("CLIENT", "UNPAUSE")
        }

        assertThat(core.requests).isEmpty()
    }

    @Test
    fun `일치하는 토큰은 재사용할 수 있고 본문을 그대로 전달한다`() {
        val member = newMember()
        val admission = admission(member)
        val body = "{ \"seatIds\": [ 4, 5 ], \"scheduleId\": 7 }"

        repeat(2) { post(body, admission, member = member).expectStatus().isOk }

        assertThat(core.requests).hasSize(2)
        core.requests.forEach {
            assertThat(it.body).isEqualTo(body)
            assertThat(it.headers.getFirst("X-Admission-Token")).isNull()
        }
    }

    @Test
    fun `정책이 없으면 토큰 없이 본문을 그대로 전달한다`() {
        val body = "{ \"seatIds\": [ 4, 5 ], \"scheduleId\": 19 }"

        post(body, member = newMember()).expectStatus().isOk

        assertThat(core.requests).singleElement().satisfies({
            assertThat(it.body).isEqualTo(body)
            assertThat(it.headers.getFirst("X-Admission-Token")).isNull()
        })
    }

    @Test
    fun `기간 시작부터 토큰을 요구하고 종료부터는 통과시킨다`() {
        val now = clock.millis()
        window(20, now + 1, now + 10_000)
        window(21, now, now + 10_000)
        window(22, now - 1, now + 10_000)
        window(23, now - 10_000, now)

        listOf(20, 23).forEach {
            post("""{"scheduleId":$it}""", member = newMember()).expectStatus().isOk
        }
        listOf(21, 22).forEach {
            val body = """{"scheduleId":$it}"""
            post(body, member = newMember()).expectStatus().isForbidden
                .expectBody().jsonPath("$.code").isEqualTo("ADMISSION_TOKEN_REQUIRED")
            val member = newMember()
            post(body, admission(member, "$it"), member = member).expectStatus().isOk
        }

        assertThat(core.requests).hasSize(4)
    }

    @Test
    fun `기간 판정보다 예매 생성 한도가 먼저 적용된다`() {
        val now = clock.millis()
        window(24, now, now + 10_000)
        val member = newMember()
        val body = """{"scheduleId":24}"""

        repeat(2) { post(body, member = member).expectStatus().isForbidden }
        post(body, member = member).expectStatus().isEqualTo(429)
            .expectBody().jsonPath("$.code").isEqualTo("RATE_LIMITED")

        assertThat(core.requests).isEmpty()
    }

    @Test
    fun `토큰이 무효이거나 회원 또는 회차가 다르면 거부한다`() {
        val body = """{"scheduleId":7,"seatIds":[1]}"""
        val scheduleMember = newMember()
        // (입장 토큰, 요청 JWT 회원): 무효 토큰, 회원 불일치, 같은 회원의 회차 불일치
        val invalid = listOf(
            UUID.randomUUID().toString() to newMember(),
            admission(member = "43") to newMember(),
            admission(member = scheduleMember, schedule = "8") to scheduleMember,
        )

        invalid.forEach { (admission, member) ->
            post(body, admission, member = member)
                .expectStatus().isForbidden.expectBody().jsonPath("$.code").isEqualTo("ADMISSION_TOKEN_INVALID")
        }

        assertThat(core.requests).isEmpty()
    }

    @Test
    fun `유효하지 않거나 큰 본문은 거부한다`() {
        val bodies = listOf("{", "{}", """{"scheduleId":"7"}""", """{"scheduleId":7,"padding":"${"x".repeat(16384)}"}""")

        bodies.forEach {
            val member = newMember()
            post(it, admission(member), member = member).expectStatus().isBadRequest
                .expectBody().jsonPath("$.code").isEqualTo("INVALID_REQUEST_BODY")
            post(it, member = newMember()).expectStatus().isBadRequest
                .expectBody().jsonPath("$.code").isEqualTo("INVALID_REQUEST_BODY")
        }

        assertThat(core.requests).isEmpty()
    }

    @Test
    fun `인증 없이 생성할 수 없다`() {
        post("{}", authenticated = false).expectStatus().isUnauthorized.expectBody().jsonPath("$.code").isEqualTo("UNAUTHORIZED")

        assertThat(core.requests).isEmpty()
    }

    @Test
    fun `결제와 조회에는 입장 토큰을 요구하지 않는다`() {
        client.post().uri("/api/v1/bookings/1/payments").exchange().expectStatus().isOk
        client.get().uri("/api/v1/bookings/me").exchange().expectStatus().isOk

        assertThat(core.requests).hasSize(2)
    }
}
