package io.github.ticketing.settlement.application.port.required

import io.github.ticketing.settlement.application.port.provided.DatedSalesStats
import io.github.ticketing.settlement.application.port.provided.PerformanceSalesStats
import io.github.ticketing.settlement.application.port.provided.SalesStatsPeriod
import io.github.ticketing.settlement.application.port.provided.ScheduleSalesStats

interface SalesStatsQueryPort {
    fun sumByDate(period: SalesStatsPeriod, performanceId: Long?): List<DatedSalesStats>
    fun sumBySchedule(period: SalesStatsPeriod, performanceId: Long): List<ScheduleSalesStats>
    fun rankPerformances(period: SalesStatsPeriod, limit: Int): List<PerformanceSalesStats>
}
