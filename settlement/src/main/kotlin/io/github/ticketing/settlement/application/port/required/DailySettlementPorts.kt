package io.github.ticketing.settlement.application.port.required

import io.github.ticketing.settlement.application.port.provided.AdminSettlementFilter
import io.github.ticketing.settlement.application.port.provided.AdminSettlementRow
import io.github.ticketing.settlement.application.port.provided.DailySettlementView
import io.github.ticketing.settlement.application.port.provided.SettlementCursor
import io.github.ticketing.settlement.application.port.provided.SettlementTotals
import io.github.ticketing.settlement.domain.DailySettlement
import java.math.BigDecimal
import java.time.LocalDate

data class PerformanceTotals(
    val performanceId: Long,
    val organizerId: Long,
    val saleCount: Int,
    val saleAmount: BigDecimal,
    val refundCount: Int,
    val refundAmount: BigDecimal,
    val platformDiscountAmount: BigDecimal,
)

interface SettlementQueryPort {
    fun findDailySettlements(organizerId: Long, from: LocalDate, to: LocalDate): List<DailySettlementView>

    fun findAdminSettlements(filter: AdminSettlementFilter, cursor: SettlementCursor?, limit: Int): List<AdminSettlementRow>

    fun sumAdminSettlements(filter: AdminSettlementFilter): SettlementTotals

    fun findPerformanceTotals(date: LocalDate, afterPerformanceId: Long?, limit: Int): List<PerformanceTotals>
}

interface DailySettlementCommandPort {
    fun upsertAll(settlements: List<DailySettlement>)
}
