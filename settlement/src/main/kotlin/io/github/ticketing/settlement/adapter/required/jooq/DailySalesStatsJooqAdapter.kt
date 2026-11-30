package io.github.ticketing.settlement.adapter.required.jooq

import io.github.ticketing.settlement.application.port.required.SalesStatsCommandPort
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import ticketing.jooq.settlement.tables.references.BOOKING_REFUND
import ticketing.jooq.settlement.tables.references.BOOKING_SALE
import ticketing.jooq.settlement.tables.references.DAILY_SALES_STATS
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

@Repository
class DailySalesStatsJooqAdapter(private val dsl: DSLContext) : SalesStatsCommandPort {
    override fun replaceDailyStats(date: LocalDate, calculatedAt: Instant) {
        // 서로 다른 run.id의 실행도 같은 날짜의 삭제와 적재가 겹치지 않게 한다.
        dsl.fetch("select pg_advisory_xact_lock(?, ?)", SALES_STATS_LOCK, date.toEpochDay().toInt())
        dsl.deleteFrom(DAILY_SALES_STATS).where(DAILY_SALES_STATS.STATS_DATE.eq(date)).execute()

        val start = date.atStartOfDay(ZoneId.of("Asia/Seoul")).toOffsetDateTime()
        val end = date.plusDays(1).atStartOfDay(ZoneId.of("Asia/Seoul")).toOffsetDateTime()
        val sale = BOOKING_SALE
        val refund = BOOKING_REFUND
        val stats = DAILY_SALES_STATS
        val sales = dsl.select(
            sale.SCHEDULE_ID,
            sale.PERFORMANCE_ID,
            sale.ORGANIZER_ID,
            DSL.inline(1).`as`("sale_count"),
            DSL.coalesce(sale.SEAT_COUNT, 0).`as`("seat_count"),
            DSL.`when`(sale.SEAT_COUNT.isNull, 1).otherwise(0).`as`("unknown_seat_sale_count"),
            sale.LIST_AMOUNT.cast(BigDecimal::class.java).`as`("sale_amount"),
            DSL.inline(0).`as`("refund_count"),
            DSL.inline(BigDecimal.ZERO).`as`("refund_amount"),
        ).from(sale).where(sale.CONFIRMED_AT.ge(start).and(sale.CONFIRMED_AT.lt(end)))
        val refunds = dsl.select(
            sale.SCHEDULE_ID,
            sale.PERFORMANCE_ID,
            sale.ORGANIZER_ID,
            DSL.inline(0),
            DSL.inline(0),
            DSL.inline(0),
            DSL.inline(BigDecimal.ZERO),
            DSL.inline(1),
            sale.LIST_AMOUNT.cast(BigDecimal::class.java),
        ).from(refund).join(sale).on(refund.BOOKING_ID.eq(sale.BOOKING_ID))
            .where(refund.CANCELLED_AT.ge(start).and(refund.CANCELLED_AT.lt(end)))

        val events = sales.unionAll(refunds).asTable("sales_events")
        val scheduleId = requireNotNull(events.field(sale.SCHEDULE_ID))
        val performanceId = requireNotNull(events.field(sale.PERFORMANCE_ID))
        val organizerId = requireNotNull(events.field(sale.ORGANIZER_ID))
        val saleAmount = DSL.sum(requireNotNull(events.field("sale_amount", BigDecimal::class.java)))
        val refundAmount = DSL.sum(requireNotNull(events.field("refund_amount", BigDecimal::class.java)))

        dsl.insertInto(
            stats,
            stats.STATS_DATE, stats.SCHEDULE_ID, stats.PERFORMANCE_ID, stats.ORGANIZER_ID,
            stats.SALE_COUNT, stats.SEAT_COUNT, stats.UNKNOWN_SEAT_SALE_COUNT, stats.SALE_AMOUNT,
            stats.REFUND_COUNT, stats.REFUND_AMOUNT, stats.NET_AMOUNT, stats.CALCULATED_AT,
        ).select(
            dsl.select(
                DSL.`val`(date), scheduleId, performanceId, organizerId,
                DSL.sum(requireNotNull(events.field("sale_count", Int::class.java))).cast(stats.SALE_COUNT.dataType),
                DSL.sum(requireNotNull(events.field("seat_count", Int::class.java))).cast(stats.SEAT_COUNT.dataType),
                DSL.sum(requireNotNull(events.field("unknown_seat_sale_count", Int::class.java)))
                    .cast(stats.UNKNOWN_SEAT_SALE_COUNT.dataType),
                saleAmount,
                DSL.sum(requireNotNull(events.field("refund_count", Int::class.java))).cast(stats.REFUND_COUNT.dataType),
                refundAmount, saleAmount.minus(refundAmount), DSL.`val`(calculatedAt.atOffset(ZoneOffset.UTC)),
            ).from(events).groupBy(scheduleId, performanceId, organizerId),
        ).execute()
    }

    private companion object {
        const val SALES_STATS_LOCK = 0x53414c45
    }
}
