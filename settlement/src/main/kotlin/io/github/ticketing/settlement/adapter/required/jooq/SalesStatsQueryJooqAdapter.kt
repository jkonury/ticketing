package io.github.ticketing.settlement.adapter.required.jooq

import io.github.ticketing.settlement.application.port.provided.DatedSalesStats
import io.github.ticketing.settlement.application.port.provided.PerformanceSalesStats
import io.github.ticketing.settlement.application.port.provided.SalesStatsPeriod
import io.github.ticketing.settlement.application.port.provided.SalesStatsTotals
import io.github.ticketing.settlement.application.port.provided.ScheduleSalesStats
import io.github.ticketing.settlement.application.port.required.SalesStatsQueryPort
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.Record
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import ticketing.jooq.settlement.tables.references.DAILY_SALES_STATS

@Repository
class SalesStatsQueryJooqAdapter(private val dsl: DSLContext) : SalesStatsQueryPort {
    private val stats = DAILY_SALES_STATS
    private val saleCount = DSL.sum(stats.SALE_COUNT)
    private val seatCount = DSL.sum(stats.SEAT_COUNT)
    private val unknownSaleCount = DSL.sum(stats.UNKNOWN_SEAT_SALE_COUNT)
    private val saleAmount = DSL.sum(stats.SALE_AMOUNT)
    private val refundCount = DSL.sum(stats.REFUND_COUNT)
    private val refundAmount = DSL.sum(stats.REFUND_AMOUNT)
    private val netAmount = DSL.sum(stats.NET_AMOUNT)
    private val totals = listOf(saleCount, seatCount, unknownSaleCount, saleAmount, refundCount, refundAmount, netAmount)

    override fun sumByDate(period: SalesStatsPeriod, performanceId: Long?): List<DatedSalesStats> =
        selectTotals(stats.STATS_DATE).where(dateCondition(period))
            .and(performanceId?.let { stats.PERFORMANCE_ID.eq(it) } ?: DSL.noCondition())
            .groupBy(stats.STATS_DATE)
            .fetch { DatedSalesStats(requireNotNull(it[stats.STATS_DATE]), it.toTotals()) }

    override fun sumBySchedule(period: SalesStatsPeriod, performanceId: Long): List<ScheduleSalesStats> =
        selectTotals(stats.SCHEDULE_ID).where(dateCondition(period)).and(stats.PERFORMANCE_ID.eq(performanceId))
            .groupBy(stats.SCHEDULE_ID).orderBy(stats.SCHEDULE_ID)
            .fetch { ScheduleSalesStats(requireNotNull(it[stats.SCHEDULE_ID]), it.toTotals()) }

    override fun rankPerformances(period: SalesStatsPeriod, limit: Int): List<PerformanceSalesStats> =
        selectTotals(stats.PERFORMANCE_ID, stats.ORGANIZER_ID).where(dateCondition(period))
            .groupBy(stats.PERFORMANCE_ID, stats.ORGANIZER_ID).orderBy(netAmount.desc(), stats.PERFORMANCE_ID.asc()).limit(limit)
            .fetch {
                PerformanceSalesStats(requireNotNull(it[stats.PERFORMANCE_ID]), requireNotNull(it[stats.ORGANIZER_ID]), it.toTotals())
            }

    private fun selectTotals(vararg keys: Field<*>) = dsl.select(keys.toList() + totals).from(stats)

    private fun dateCondition(period: SalesStatsPeriod) = stats.STATS_DATE.between(period.from, period.to)

    private fun Record.toTotals() = SalesStatsTotals(
        requireNotNull(get(saleCount)).longValueExact(),
        requireNotNull(get(seatCount)).longValueExact(),
        requireNotNull(get(unknownSaleCount)).longValueExact(),
        requireNotNull(get(saleAmount)),
        requireNotNull(get(refundCount)).longValueExact(),
        requireNotNull(get(refundAmount)),
        requireNotNull(get(netAmount)),
    )
}
