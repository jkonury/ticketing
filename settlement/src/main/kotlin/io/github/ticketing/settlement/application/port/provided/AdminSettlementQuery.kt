package io.github.ticketing.settlement.application.port.provided

import java.math.BigDecimal
import java.time.LocalDate

data class AdminSettlementQuery(val filter: AdminSettlementFilter, val cursor: SettlementCursor?, val size: Int)

data class AdminSettlementFilter(val from: LocalDate, val to: LocalDate, val organizerId: Long?, val performanceId: Long?)

data class SettlementCursor(val date: LocalDate, val performanceId: Long)

data class AdminSettlementRow(val settlement: DailySettlementView, val organizerId: Long) {
    fun cursor() = SettlementCursor(settlement.settlementDate, settlement.performanceId)
}

data class AdminSettlementPage(val items: List<AdminSettlementRow>, val nextCursor: SettlementCursor?, val totals: SettlementTotals)

data class SettlementTotals(
    val saleCount: Long,
    val saleAmount: BigDecimal,
    val refundCount: Long,
    val refundAmount: BigDecimal,
    val netAmount: BigDecimal,
    val feeAmount: BigDecimal,
    val payoutAmount: BigDecimal,
)
