package io.github.ticketing.settlement.adapter.provided.batch

import io.github.ticketing.SettlementTestContainers
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.batch.core.BatchStatus
import org.springframework.batch.core.job.Job
import org.springframework.batch.core.job.parameters.JobParametersBuilder
import org.springframework.batch.core.launch.JobOperator
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.ActiveProfiles
import ticketing.jooq.settlement.tables.references.BOOKING_REFUND
import ticketing.jooq.settlement.tables.references.BOOKING_SALE
import ticketing.jooq.settlement.tables.references.DAILY_SALES_STATS
import java.time.LocalDate
import java.time.OffsetDateTime

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.NONE,
    properties = ["spring.batch.job.enabled=false"],
)
@ActiveProfiles("batch")
@Import(SettlementTestContainers::class)
class DailySalesStatsJobTests(
    private val operator: JobOperator,
    @Qualifier("dailySalesStatsJob") private val job: Job,
    private val dsl: DSLContext,
) {
    @Test
    fun `KST 확정일과 취소일의 회차별 통계를 집계하고 지연 사본을 반영한다`() {
        val beforeMidnight = "2027-03-10T14:59:59Z"
        val afterMidnight = "2027-03-10T15:00:00Z"
        val previous = LocalDate.parse("2027-03-10")
        val today = previous.plusDays(1)
        sale(97301, 81, beforeMidnight, 3)
        sale(97302, 82, afterMidnight, 2)
        sale(97303, 82, afterMidnight, null)
        refund(97301, afterMidnight)
        refund(97304, afterMidnight)

        run(previous)
        run(today)

        val earlier = stats(previous).single()
        assertThat(earlier.scheduleId).isEqualTo(81)
        assertThat(earlier.seatCount).isEqualTo(3L)
        assertThat(earlier.netAmount).isEqualByComparingTo("100")
        val (refunded, sold) = stats(today).also { assertThat(it).hasSize(2) }
        assertThat(refunded.scheduleId).isEqualTo(81)
        assertThat(refunded.saleCount).isZero()
        assertThat(refunded.seatCount).isZero()
        assertThat(refunded.refundCount).isEqualTo(1L)
        assertThat(refunded.refundAmount).isEqualByComparingTo("100")
        assertThat(refunded.netAmount).isEqualByComparingTo("-100")
        assertThat(sold.scheduleId).isEqualTo(82)
        assertThat(sold.saleCount).isEqualTo(2L)
        assertThat(sold.seatCount).isEqualTo(2L)
        assertThat(sold.unknownSeatSaleCount).isEqualTo(1L)
        assertThat(sold.saleAmount).isEqualByComparingTo("200")

        sale(97305, 82, afterMidnight, 4)
        run(today, 1)
        val updated = stats(today)
        assertThat(updated.last().saleCount).isEqualTo(3L)
        assertThat(updated.last().seatCount).isEqualTo(6L)

        run(today, 2)

        val statsFields = DAILY_SALES_STATS.fields().filterNot { it == DAILY_SALES_STATS.CALCULATED_AT }
        assertThat(stats(today).map { row -> statsFields.map { row[it] } })
            .isEqualTo(updated.map { row -> statsFields.map { row[it] } })
        assertThat(stats(previous)).containsExactly(earlier)
    }

    @Test
    fun `대상 날짜가 없거나 형식이 잘못됐거나 식별 파라미터가 아니면 실행하지 않는다`() {
        val invalidParameters = listOf(
            JobParametersBuilder().toJobParameters() to "targetDate is required",
            JobParametersBuilder().addString("targetDate", "2027-02-30").toJobParameters() to "targetDate must be an ISO date",
            JobParametersBuilder().addString("targetDate", "2027-03-10", false).addLong("run.id", 99).toJobParameters()
                to "targetDate must be identifying",
        )

        invalidParameters.forEach { (parameters, message) ->
            assertThatThrownBy { operator.start(job, parameters) }.hasMessageContaining(message)
        }
    }

    private fun run(date: LocalDate, run: Long = 0) {
        val parameters = JobParametersBuilder().addLocalDate("targetDate", date).addLong("run.id", run).toJobParameters()
        assertThat(operator.start(job, parameters).status).isEqualTo(BatchStatus.COMPLETED)
    }

    private fun stats(date: LocalDate) = dsl.selectFrom(DAILY_SALES_STATS)
        .where(DAILY_SALES_STATS.STATS_DATE.eq(date))
        .orderBy(DAILY_SALES_STATS.SCHEDULE_ID)
        .fetch()

    private fun sale(bookingId: Long, scheduleId: Long, timestamp: String, seats: Int?) {
        val time = OffsetDateTime.parse(timestamp)
        dsl.insertInto(BOOKING_SALE)
            .set(BOOKING_SALE.BOOKING_ID, bookingId)
            .set(BOOKING_SALE.SCHEDULE_ID, scheduleId)
            .set(BOOKING_SALE.PERFORMANCE_ID, 91L)
            .set(BOOKING_SALE.ORGANIZER_ID, 92L)
            .set(BOOKING_SALE.AMOUNT, 80L)
            .set(BOOKING_SALE.LIST_AMOUNT, 100L)
            .set(BOOKING_SALE.DISCOUNT_AMOUNT, 20L)
            .set(BOOKING_SALE.SEAT_COUNT, seats)
            .set(BOOKING_SALE.CONFIRMED_AT, time)
            .set(BOOKING_SALE.RECEIVED_AT, time)
            .execute()
    }

    private fun refund(bookingId: Long, timestamp: String) {
        val time = OffsetDateTime.parse(timestamp)
        dsl.insertInto(BOOKING_REFUND)
            .set(BOOKING_REFUND.BOOKING_ID, bookingId)
            .set(BOOKING_REFUND.PERFORMANCE_ID, 91L)
            .set(BOOKING_REFUND.ORGANIZER_ID, 92L)
            .set(BOOKING_REFUND.REASON, "REFUND")
            .set(BOOKING_REFUND.CANCELLED_AT, time)
            .set(BOOKING_REFUND.RECEIVED_AT, time)
            .execute()
    }
}
