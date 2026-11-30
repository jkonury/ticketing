package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.SettlementWebTestSupport
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult

class SettlementApiIntegrationTests(private val mockMvcTester: MockMvcTester, private val dsl: DSLContext) : SettlementWebTestSupport() {

    private fun get(url: String, token: String): MvcTestResult =
        mockMvcTester.get().uri(url).header("Authorization", "Bearer $token").exchange()

    @Test
    fun `주최자는 기간 내 자기 정산만 날짜와 공연 순으로 조회한다`() {
        val owner = 1100L
        val other = 1101L
        val token = token(owner)
        val base = System.nanoTime()
        DailySettlementFixture.insert(dsl, owner, base + 2, "2026-11-10")
        DailySettlementFixture.insert(dsl, owner, base + 1, "2026-11-10")
        DailySettlementFixture.insert(dsl, owner, base + 3, "2026-11-01")
        DailySettlementFixture.insert(dsl, owner, base + 4, "2026-10-31")
        DailySettlementFixture.insert(dsl, other, base + 5, "2026-11-01")

        assertThat(get("/api/v1/settlements?from=2026-11-01&to=2026-11-10", token))
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath("$.length()").isEqualTo(3)
                extractingPath("$[0].performanceId").isEqualTo(base + 3)
                extractingPath("$[1].performanceId").isEqualTo(base + 1)
                extractingPath("$[2].performanceId").isEqualTo(base + 2)
                extractingPath("$[0].settlementDate").isEqualTo("2026-11-01")
                extractingPath("$[0].saleCount").isEqualTo(3)
                extractingPath("$[0].saleAmount").isEqualTo(300000)
                extractingPath("$[0].refundCount").isEqualTo(1)
                extractingPath("$[0].refundAmount").isEqualTo(100000)
                extractingPath("$[0].netAmount").isEqualTo(200000)
                extractingPath("$[0].feeRate").isEqualTo(0.1)
                extractingPath("$[0].feeAmount").isEqualTo(20000)
                extractingPath("$[0].payoutAmount").isEqualTo(180000)
            }
        assertThat(get("/api/v1/settlements?from=2026-12-01&to=2026-12-31", token))
            .hasStatus(HttpStatus.OK)
            .bodyJson().extractingPath("$.length()").isEqualTo(0)
    }

    @Test
    fun `플랫폼 할인 부담액은 주최자 응답에 노출하지 않는다`() {
        val owner = 1102L
        val token = token(owner)
        DailySettlementFixture.insert(dsl, owner, System.nanoTime(), "2026-11-05", platformDiscount = 2000)

        assertThat(get("/api/v1/settlements?from=2026-11-01&to=2026-11-10", token))
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath("$[0].saleAmount").isEqualTo(300000)
                doesNotHavePath("$[0].platformDiscountAmount")
                doesNotHavePath("$[0].platformDiscount")
                doesNotHavePath("$[0].discountAmount")
            }
    }

    @Test
    fun `일반 사용자는 403이고 인증이 없으면 401이다`() {
        val token = token(1103, "USER")
        val url = "/api/v1/settlements?from=2026-11-01&to=2026-11-10"

        assertThat(get(url, token)).hasStatus(HttpStatus.FORBIDDEN)
        mockMvcTester.get().uri(url).assertThat().hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `잘못된 기간과 날짜 또는 누락된 날짜는 400이다`() {
        val token = token(1104)
        val queries = listOf("from=2026-11-10&to=2026-11-01", "from=2026-11-01&to=2026-12-02", "from=bad&to=2026-11-10", "to=2026-11-10")

        queries.forEach { query ->
            assertThat(get("/api/v1/settlements?$query", token))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.code").isEqualTo("INVALID_SETTLEMENT_PERIOD")
        }
    }
}
