package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.SettlementWebTestSupport
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import ticketing.jooq.settlement.tables.references.DAILY_SALES_STATS
import java.math.BigDecimal
import java.time.LocalDate
import java.time.OffsetDateTime

class AdminSalesStatsApiIntegrationTests(private val mockMvcTester: MockMvcTester, private val dsl: DSLContext) :
    SettlementWebTestSupport() {
    private val url = "/api/v1/admin/sales-stats"

    @Test
    fun `관리자만 일별 추이와 공연 순위를 조회한다`() {
        val query = "from=2026-07-01&to=2026-07-03"

        for (path in listOf("daily", "performances")) {
            assertThat(get(path, query)).hasStatus(HttpStatus.OK)
            assertThat(get(path, query, "ORGANIZER")).hasStatus(HttpStatus.FORBIDDEN)
            assertThat(get(path, query, "USER")).hasStatus(HttpStatus.FORBIDDEN)
            mockMvcTester.get().uri("$url/$path?$query").assertThat().hasStatus(HttpStatus.UNAUTHORIZED)
        }
    }

    @Test
    fun `날짜를 0으로 채우고 공연을 선택하면 같은 합계를 회차별로 제공한다`() {
        val query = "from=2026-06-01&to=2026-06-03"
        insert("2026-06-03", 52, 41, 40, refund = 60)
        insert("2026-06-02", 51, 41, 300)
        insert("2026-06-02", 53, 42, 200)

        assertThat(get("daily", query)).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items[*].date").isEqualTo(listOf("2026-06-01", "2026-06-02", "2026-06-03"))
            extractingPath("$.items[*].netAmount").isEqualTo(listOf(0, 500, -20))
            extractingPath("$.schedules.length()").isEqualTo(0)
        }
        assertThat(get("daily", "$query&performanceId=41")).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items[*].netAmount").isEqualTo(listOf(0, 300, -20))
            extractingPath("$.items[*].seatCount").isEqualTo(listOf(0, 2, 2))
            extractingPath("$.items[*].unknownSeatSaleCount").isEqualTo(listOf(0, 1, 1))
            extractingPath("$.schedules[*].scheduleId").isEqualTo(listOf(51, 52))
            extractingPath("$.schedules[*].netAmount").isEqualTo(listOf(300, -20))
            extractingPath("$.schedules[*].refundCount").isEqualTo(listOf(0, 1))
            doesNotHavePath("$.items[1].discountAmount")
            doesNotHavePath("$.schedules[0].platformDiscountAmount")
        }
    }

    @Test
    fun `공연을 순판매액과 공연 ID 순서로 정렬하고 조회 건수를 제한한다`() {
        val query = "from=2026-05-01&to=2026-05-03"
        insert("2026-05-01", 64, 73, 700)
        insert("2026-05-01", 63, 72, 200)
        insert("2026-05-02", 61, 71, 350, refund = 150)
        insert("2026-05-02", 62, 74, 100)

        assertThat(get("performances", "$query&limit=3")).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items[*].performanceId").isEqualTo(listOf(73, 71, 72))
            extractingPath("$.items[*].netAmount").isEqualTo(listOf(700, 200, 200))
            extractingPath("$.items[1].organizerId").isEqualTo(83)
            doesNotHavePath("$.items[0].discountAmount")
        }
    }

    @Test
    fun `기간은 양끝을 포함해 최대 92일이고 순위 조회 건수는 최대 50개다`() {
        assertThat(get("daily", "from=2026-04-01&to=2026-07-01")).hasStatus(HttpStatus.OK)
            .bodyJson().extractingPath("$.items.length()").isEqualTo(92)

        listOf(
            "from=2026-04-01&to=2026-07-02",
            "from=2026-07-02&to=2026-07-01",
            "from=bad&to=2026-07-01",
            "to=2026-07-01",
        ).forEach { query ->
            for (path in listOf("daily", "performances")) {
                assertThat(get(path, query)).hasStatus(HttpStatus.BAD_REQUEST)
                    .bodyJson().extractingPath("$.code").isEqualTo("INVALID_SALES_STATS_PERIOD")
            }
        }
        for (limit in listOf("0", "51")) {
            assertThat(get("performances", "from=2026-07-01&to=2026-07-01&limit=$limit")).hasStatus(HttpStatus.BAD_REQUEST)
        }
    }

    private fun get(path: String, query: String, role: String = "ADMIN") =
        mockMvcTester.get().uri("$url/$path?$query").header("Authorization", "Bearer ${token(1106, role)}").exchange()

    private fun insert(date: String, schedule: Long, performance: Long, sale: Long, refund: Long = 0) {
        val stats = DAILY_SALES_STATS
        dsl.insertInto(stats)
            .set(stats.STATS_DATE, LocalDate.parse(date))
            .set(stats.SCHEDULE_ID, schedule)
            .set(stats.PERFORMANCE_ID, performance)
            .set(stats.ORGANIZER_ID, 83L)
            .set(stats.SALE_COUNT, 2L)
            .set(stats.SEAT_COUNT, 2L)
            .set(stats.UNKNOWN_SEAT_SALE_COUNT, 1L)
            .set(stats.SALE_AMOUNT, BigDecimal.valueOf(sale))
            .set(stats.REFUND_COUNT, if (refund > 0) 1L else 0L)
            .set(stats.REFUND_AMOUNT, BigDecimal.valueOf(refund))
            .set(stats.NET_AMOUNT, BigDecimal.valueOf(sale - refund))
            .set(stats.CALCULATED_AT, OffsetDateTime.parse("2026-11-12T00:00:00Z"))
            .execute()
    }
}
