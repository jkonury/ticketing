package io.github.ticketing.settlement.adapter.provided.web

import org.jooq.DSLContext
import ticketing.jooq.settlement.tables.references.DAILY_SETTLEMENT
import java.math.BigDecimal
import java.time.LocalDate
import java.time.OffsetDateTime

internal object DailySettlementFixture {
    fun insert(dsl: DSLContext, organizer: Long, performance: Long, date: String, platformDiscount: Long = 0) {
        dsl.insertInto(DAILY_SETTLEMENT)
            .set(DAILY_SETTLEMENT.SETTLEMENT_DATE, LocalDate.parse(date))
            .set(DAILY_SETTLEMENT.PERFORMANCE_ID, performance)
            .set(DAILY_SETTLEMENT.ORGANIZER_ID, organizer)
            .set(DAILY_SETTLEMENT.SALE_COUNT, 3)
            .set(DAILY_SETTLEMENT.SALE_AMOUNT, BigDecimal(300000))
            .set(DAILY_SETTLEMENT.REFUND_COUNT, 1)
            .set(DAILY_SETTLEMENT.REFUND_AMOUNT, BigDecimal(100000))
            .set(DAILY_SETTLEMENT.NET_AMOUNT, BigDecimal(200000))
            .set(DAILY_SETTLEMENT.FEE_RATE, BigDecimal("0.1000"))
            .set(DAILY_SETTLEMENT.FEE_AMOUNT, BigDecimal(20000))
            .set(DAILY_SETTLEMENT.PAYOUT_AMOUNT, BigDecimal(180000))
            .set(DAILY_SETTLEMENT.PLATFORM_DISCOUNT_AMOUNT, BigDecimal(platformDiscount))
            .set(DAILY_SETTLEMENT.CALCULATED_AT, OffsetDateTime.parse("2026-11-12T00:00:00Z"))
            .execute()
    }
}
