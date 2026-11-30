package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.SettlementWebTestSupport
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester

class AdminSettlementApiIntegrationTests(private val mockMvcTester: MockMvcTester, private val dsl: DSLContext) :
    SettlementWebTestSupport() {
    private val url = "/api/v1/admin/settlements"
    private val period = "from=2026-08-01&to=2026-08-31"

    @Test
    fun `관리자만 전체 정산을 조회한다`() {
        assertThat(get(period)).hasStatus(HttpStatus.OK)
            .bodyJson().extractingPath("$.totals.saleCount").isEqualTo(0)
        assertThat(get(period, "ORGANIZER")).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(get(period, "USER")).hasStatus(HttpStatus.FORBIDDEN)
        mockMvcTester.get().uri("$url?$period").assertThat().hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `정산일과 공연 순서의 페이지 이동에 필터 전체 합계를 유지한다`() {
        val organizer = System.nanoTime()
        val firstPerformance = organizer + 1
        val secondPerformance = organizer + 2
        val thirdPerformance = organizer + 3
        val query = "from=2026-09-01&to=2026-09-30"
        DailySettlementFixture.insert(dsl, organizer, thirdPerformance, "2026-09-02")
        DailySettlementFixture.insert(dsl, organizer + 1, secondPerformance, "2026-09-01")
        DailySettlementFixture.insert(dsl, organizer, firstPerformance, "2026-09-01", platformDiscount = 2000)

        assertThat(get("$query&size=1")).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items.length()").isEqualTo(1)
            extractingPath("$.items[0].performanceId").isEqualTo(firstPerformance)
            extractingPath("$.items[0].organizerId").isEqualTo(organizer)
            extractingPath("$.nextCursor").isEqualTo("2026-09-01:$firstPerformance")
            extractingPath("$.totals.saleCount").isEqualTo(9)
            extractingPath("$.totals.saleAmount").isEqualTo(900000)
            extractingPath("$.totals.refundCount").isEqualTo(3)
            extractingPath("$.totals.refundAmount").isEqualTo(300000)
            extractingPath("$.totals.netAmount").isEqualTo(600000)
            extractingPath("$.totals.feeAmount").isEqualTo(60000)
            extractingPath("$.totals.payoutAmount").isEqualTo(540000)
            doesNotHavePath("$.items[0].platformDiscountAmount")
            doesNotHavePath("$.totals.platformDiscountAmount")
        }
        assertThat(get("$query&cursor=2026-09-01:$firstPerformance")).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items.length()").isEqualTo(2)
            extractingPath("$.items[0].performanceId").isEqualTo(secondPerformance)
            extractingPath("$.items[1].performanceId").isEqualTo(thirdPerformance)
            extractingPath("$.totals.saleCount").isEqualTo(9)
        }
        assertThat(get("$query&organizerId=$organizer")).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items.length()").isEqualTo(2)
            extractingPath("$.totals.saleCount").isEqualTo(6)
        }
        assertThat(get("$query&organizerId=$organizer&performanceId=$thirdPerformance")).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items.length()").isEqualTo(1)
            extractingPath("$.items[0].performanceId").isEqualTo(thirdPerformance)
            extractingPath("$.totals.saleCount").isEqualTo(3)
        }
    }

    @Test
    fun `잘못된 기간과 커서 또는 페이지 크기는 400이다`() {
        val queries = listOf(
            "from=2026-08-01&to=2026-09-01",
            "from=2026-08-31&to=2026-08-01",
            "from=bad&to=2026-08-31",
            "to=2026-08-31",
            "$period&cursor=2026-08-01:bad",
            "$period&cursor=bad:1",
            "$period&cursor=1",
            "$period&size=0",
            "$period&size=101",
        )

        queries.forEach { query ->
            assertThat(get(query)).hasStatus(HttpStatus.BAD_REQUEST)
        }
    }

    private fun get(query: String, role: String = "ADMIN") =
        mockMvcTester.get().uri("$url?$query").header("Authorization", "Bearer ${token(1105, role)}").exchange()
}
