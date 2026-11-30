package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.settlement.application.port.provided.DatedSalesStats
import io.github.ticketing.settlement.application.port.provided.PerformanceSalesStats
import io.github.ticketing.settlement.application.port.provided.ScheduleSalesStats
import java.math.BigDecimal
import java.time.LocalDate

data class AdminDailySalesStatsResponse(val items: List<DatedSalesStatsResponse>, val schedules: List<ScheduleSalesStatsResponse>)

data class AdminPerformanceSalesStatsResponse(val items: List<PerformanceSalesStatsResponse>)

data class DatedSalesStatsResponse(
    val date: LocalDate,
    val saleCount: Long,
    val seatCount: Long,
    val unknownSeatSaleCount: Long,
    val saleAmount: BigDecimal,
    val refundCount: Long,
    val refundAmount: BigDecimal,
    val netAmount: BigDecimal,
) {
    companion object {
        fun from(stats: DatedSalesStats): DatedSalesStatsResponse {
            val totals = stats.totals
            return DatedSalesStatsResponse(
                stats.date,
                totals.saleCount,
                totals.seatCount,
                totals.unknownSeatSaleCount,
                totals.saleAmount,
                totals.refundCount,
                totals.refundAmount,
                totals.netAmount,
            )
        }
    }
}

data class ScheduleSalesStatsResponse(
    val scheduleId: Long,
    val saleCount: Long,
    val seatCount: Long,
    val unknownSeatSaleCount: Long,
    val saleAmount: BigDecimal,
    val refundCount: Long,
    val refundAmount: BigDecimal,
    val netAmount: BigDecimal,
) {
    companion object {
        fun from(stats: ScheduleSalesStats): ScheduleSalesStatsResponse {
            val totals = stats.totals
            return ScheduleSalesStatsResponse(
                stats.scheduleId,
                totals.saleCount,
                totals.seatCount,
                totals.unknownSeatSaleCount,
                totals.saleAmount,
                totals.refundCount,
                totals.refundAmount,
                totals.netAmount,
            )
        }
    }
}

data class PerformanceSalesStatsResponse(
    val performanceId: Long,
    val organizerId: Long,
    val saleCount: Long,
    val seatCount: Long,
    val unknownSeatSaleCount: Long,
    val saleAmount: BigDecimal,
    val refundCount: Long,
    val refundAmount: BigDecimal,
    val netAmount: BigDecimal,
) {
    companion object {
        fun from(stats: PerformanceSalesStats): PerformanceSalesStatsResponse {
            val totals = stats.totals
            return PerformanceSalesStatsResponse(
                stats.performanceId, stats.organizerId,
                totals.saleCount, totals.seatCount, totals.unknownSeatSaleCount, totals.saleAmount,
                totals.refundCount, totals.refundAmount, totals.netAmount,
            )
        }
    }
}
