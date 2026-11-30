package io.github.ticketing.settlement.application.service

import io.github.ticketing.settlement.application.port.provided.AdminSalesStatsQuery
import io.github.ticketing.settlement.application.port.provided.DailySalesStats
import io.github.ticketing.settlement.application.port.provided.DatedSalesStats
import io.github.ticketing.settlement.application.port.provided.InvalidSalesStatsPeriodException
import io.github.ticketing.settlement.application.port.provided.PerformanceSalesStats
import io.github.ticketing.settlement.application.port.provided.SalesStatsPeriod
import io.github.ticketing.settlement.application.port.provided.SalesStatsTotals
import io.github.ticketing.settlement.application.port.required.SalesStatsQueryPort
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

@Service
@Transactional(readOnly = true)
class SalesStatsQueryService(private val queryPort: SalesStatsQueryPort, private val clock: Clock) : AdminSalesStatsQuery {
    // 날짜별 합과 회차별 합을 배치 갱신 중에도 같은 스냅샷에서 읽는다.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    override fun findDaily(period: SalesStatsPeriod, performanceId: Long?): DailySalesStats {
        val days = period.validatedDayCount()
        val completedPeriod = period.throughYesterday()
        val byDate = queryPort.sumByDate(completedPeriod, performanceId).associateBy(DatedSalesStats::date)
        val items = List(days) { index ->
            val date = period.from.plusDays(index.toLong())
            byDate[date] ?: DatedSalesStats(date, SalesStatsTotals())
        }
        val schedules = performanceId?.let { queryPort.sumBySchedule(completedPeriod, it) }.orEmpty()

        return DailySalesStats(items, schedules)
    }

    override fun rankPerformances(period: SalesStatsPeriod, limit: Int): List<PerformanceSalesStats> {
        period.validatedDayCount()
        return queryPort.rankPerformances(period.throughYesterday(), limit)
    }

    private fun SalesStatsPeriod.throughYesterday(): SalesStatsPeriod =
        copy(to = minOf(to, LocalDate.now(clock.withZone(ZoneId.of("Asia/Seoul"))).minusDays(1)))

    private fun SalesStatsPeriod.validatedDayCount(): Int {
        val days = ChronoUnit.DAYS.between(from, to)
        if (days !in 0..MAX_PERIOD_DAYS_DIFFERENCE) throw InvalidSalesStatsPeriodException()

        return days.toInt() + 1
    }

    private companion object {
        const val MAX_PERIOD_DAYS_DIFFERENCE = 91L
    }
}
