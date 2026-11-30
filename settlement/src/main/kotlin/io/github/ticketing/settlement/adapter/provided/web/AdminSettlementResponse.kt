package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.settlement.application.port.provided.AdminSettlementRow
import io.github.ticketing.settlement.application.port.provided.SettlementTotals
import java.math.BigDecimal
import java.time.LocalDate

data class AdminSettlementResponse(val items: List<AdminSettlementItemResponse>, val nextCursor: String?, val totals: SettlementTotals)

data class AdminSettlementItemResponse(
    val settlementDate: LocalDate,
    val performanceId: Long,
    val organizerId: Long,
    val saleCount: Int,
    val saleAmount: BigDecimal,
    val refundCount: Int,
    val refundAmount: BigDecimal,
    val netAmount: BigDecimal,
    val feeRate: BigDecimal,
    val feeAmount: BigDecimal,
    val payoutAmount: BigDecimal,
) {
    companion object {
        fun from(row: AdminSettlementRow): AdminSettlementItemResponse {
            val view = row.settlement
            return AdminSettlementItemResponse(
                view.settlementDate, view.performanceId, row.organizerId, view.saleCount, view.saleAmount,
                view.refundCount, view.refundAmount, view.netAmount, view.feeRate, view.feeAmount, view.payoutAmount,
            )
        }
    }
}
