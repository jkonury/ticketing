package io.github.ticketing.realtime

import org.junit.jupiter.api.Test
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.http.MediaType
import org.springframework.test.web.reactive.server.WebTestClient
import ticketing.testing.OpenApiSnapshot
import java.time.Duration

class OpenApiContractTests(client: WebTestClient, redis: ReactiveStringRedisTemplate) : RealtimeIntegrationTestSupport(client, redis) {
    @Test
    fun `HTTP API는 커밋된 OpenAPI 계약과 같다`() {
        // 첫 요청은 Springdoc 스펙 생성까지 기다리므로 CI에서 기본 5초를 넘길 수 있다.
        val result = client.mutate()
            .responseTimeout(Duration.ofSeconds(15))
            .build()
            .get()
            .uri("/v3/api-docs")
            .accept(MediaType.APPLICATION_JSON)
            .exchange()

        val body = result.expectStatus().isOk.expectBody().returnResult().responseBody
        OpenApiSnapshot.verify("realtime", requireNotNull(body))
    }
}
