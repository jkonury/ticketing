package io.github.ticketing.settlement.application.port.required

import java.time.Instant
import java.time.LocalDate

interface SalesStatsCommandPort {
    fun replaceDailyStats(date: LocalDate, calculatedAt: Instant)
}
