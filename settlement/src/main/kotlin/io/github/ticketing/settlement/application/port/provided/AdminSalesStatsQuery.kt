package io.github.ticketing.settlement.application.port.provided

import io.github.ticketing.DomainException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.LocalDate

interface AdminSalesStatsQuery {
    fun findDaily(period: SalesStatsPeriod, performanceId: Long?): DailySalesStats
    fun rankPerformances(period: SalesStatsPeriod, limit: Int): List<PerformanceSalesStats>
}

data class SalesStatsPeriod(val from: LocalDate, val to: LocalDate)

data class SalesStatsTotals(
    val saleCount: Long = 0,
    val seatCount: Long = 0,
    val unknownSeatSaleCount: Long = 0,
    val saleAmount: BigDecimal = BigDecimal.ZERO,
    val refundCount: Long = 0,
    val refundAmount: BigDecimal = BigDecimal.ZERO,
    val netAmount: BigDecimal = BigDecimal.ZERO,
)

data class DatedSalesStats(val date: LocalDate, val totals: SalesStatsTotals)

data class ScheduleSalesStats(val scheduleId: Long, val totals: SalesStatsTotals)

data class PerformanceSalesStats(val performanceId: Long, val organizerId: Long, val totals: SalesStatsTotals)

data class DailySalesStats(val items: List<DatedSalesStats>, val schedules: List<ScheduleSalesStats>)

class InvalidSalesStatsPeriodException :
    DomainException("INVALID_SALES_STATS_PERIOD", HttpStatus.BAD_REQUEST, "판매 통계 조회 기간은 최대 92일입니다.")
