package io.github.ticketing.booking.adapter.required.jooq

import io.github.ticketing.booking.application.port.provided.BookingCouponView
import io.github.ticketing.booking.application.port.provided.BookingDetailView
import io.github.ticketing.booking.application.port.provided.BookingPage
import io.github.ticketing.booking.application.port.provided.BookingSeatResult
import io.github.ticketing.booking.application.port.provided.BookingSummaryView
import io.github.ticketing.booking.application.port.provided.BookingView
import io.github.ticketing.booking.application.port.required.BookingQueryPort
import io.github.ticketing.booking.domain.BookingStatus
import io.github.ticketing.booking.domain.CancelReason
import io.github.ticketing.booking.domain.CouponState
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import ticketing.jooq.booking.tables.references.BOOKING_SEAT
import ticketing.jooq.booking.tables.references.SCHEDULE
import ticketing.jooq.booking.tables.references.SCHEDULE_SEAT
import ticketing.jooq.booking.tables.references.SOLD_SEAT
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneOffset
import ticketing.jooq.booking.tables.references.BOOKING_ as BOOKING

@Repository
internal class BookingQueryJooqAdapter(private val dsl: DSLContext) : BookingQueryPort {

    override fun findUpcomingScheduleIds(now: Instant, afterId: Long?, limit: Int): List<Long> =
        dsl.select(SCHEDULE.SCHEDULE_ID).from(SCHEDULE)
            .where(SCHEDULE.STARTS_AT.gt(now.atOffset(ZoneOffset.UTC)))
            .and(if (afterId == null) DSL.noCondition() else SCHEDULE.SCHEDULE_ID.gt(afterId))
            .orderBy(SCHEDULE.SCHEDULE_ID.asc()).limit(limit).fetch { requireNotNull(it[SCHEDULE.SCHEDULE_ID]) }

    override fun findSeatIds(scheduleId: Long): List<Long> =
        dsl.select(SCHEDULE_SEAT.SEAT_ID).from(SCHEDULE_SEAT).where(SCHEDULE_SEAT.SCHEDULE_ID.eq(scheduleId))
            .orderBy(SCHEDULE_SEAT.SEAT_ID.asc()).fetch { requireNotNull(it[SCHEDULE_SEAT.SEAT_ID]) }

    override fun findSoldSeatIds(scheduleId: Long): Set<Long> =
        dsl.select(SOLD_SEAT.SEAT_ID).from(SOLD_SEAT).where(SOLD_SEAT.SCHEDULE_ID.eq(scheduleId))
            .fetch { requireNotNull(it[SOLD_SEAT.SEAT_ID]) }.toSet()

    override fun findSweepCandidateIds(cutoff: Instant, paymentCutoff: Instant, afterId: Long?, limit: Int): List<Long> =
        dsl.select(BOOKING.ID).from(BOOKING)
            .where(BOOKING.STATUS.eq("PENDING"))
            .and(
                BOOKING.PAYMENT_REQUESTED_AT.isNull.and(BOOKING.EXPIRES_AT.le(cutoff.atOffset(ZoneOffset.UTC)))
                    .or(BOOKING.PAYMENT_REQUESTED_AT.isNotNull.and(BOOKING.EXPIRES_AT.le(paymentCutoff.atOffset(ZoneOffset.UTC)))),
            )
            .and(if (afterId == null) DSL.noCondition() else BOOKING.ID.gt(afterId))
            .orderBy(BOOKING.ID.asc()).limit(limit).fetch { requireNotNull(it[BOOKING.ID]) }

    /** ID 내림차순 커서 페이지. 다음 페이지 존재 여부를 알기 위해 1건 더 읽는다. */
    override fun findMyBookings(
        memberId: Long,
        cursor: Long?,
        size: Int,
        performanceId: Long?,
        view: BookingView?,
        now: Instant,
    ): BookingPage {
        val seatCount = DSL.field(
            DSL.selectCount().from(BOOKING_SEAT).where(BOOKING_SEAT.BOOKING_ID.eq(BOOKING.ID)),
        )

        val rows = dsl.select(
            BOOKING.ID,
            BOOKING.STATUS,
            SCHEDULE.PERFORMANCE_ID,
            SCHEDULE.PERFORMANCE_TITLE,
            SCHEDULE.STARTS_AT,
            seatCount,
            BOOKING.TOTAL_AMOUNT,
            BOOKING.CREATED_AT,
            BOOKING.EXPIRES_AT,
            BOOKING.PAYMENT_REQUESTED_AT,
        )
            .from(BOOKING)
            .join(SCHEDULE).on(SCHEDULE.SCHEDULE_ID.eq(BOOKING.SCHEDULE_ID))
            .where(BOOKING.MEMBER_ID.eq(memberId))
            .and(if (cursor != null) BOOKING.ID.lt(cursor) else DSL.noCondition())
            .and(if (performanceId != null) SCHEDULE.PERFORMANCE_ID.eq(performanceId) else DSL.noCondition())
            .and(viewCondition(view, now))
            .orderBy(BOOKING.ID.desc())
            .limit(size + 1)
            .fetch {
                BookingSummaryView(
                    bookingId = requireNotNull(it[BOOKING.ID]),
                    status = requireNotNull(it[BOOKING.STATUS]),
                    performanceId = requireNotNull(it[SCHEDULE.PERFORMANCE_ID]),
                    performanceTitle = requireNotNull(it[SCHEDULE.PERFORMANCE_TITLE]),
                    startsAt = requireNotNull(it[SCHEDULE.STARTS_AT]).toInstant(),
                    seatCount = requireNotNull(it[seatCount]),
                    totalAmount = BigDecimal.valueOf(requireNotNull(it[BOOKING.TOTAL_AMOUNT])),
                    createdAt = requireNotNull(it[BOOKING.CREATED_AT]).toInstant(),
                    expiresAt = requireNotNull(it[BOOKING.EXPIRES_AT]).toInstant(),
                    paymentRequestedAt = it[BOOKING.PAYMENT_REQUESTED_AT]?.toInstant(),
                )
            }

        val items = rows.take(size)
        return BookingPage(items, if (rows.size > size) items.last().bookingId else null)
    }

    private fun viewCondition(view: BookingView?, now: Instant): Condition {
        val startsAfterNow = SCHEDULE.STARTS_AT.gt(now.atOffset(ZoneOffset.UTC))
        return when (view) {
            null -> DSL.noCondition()
            BookingView.UPCOMING -> BOOKING.STATUS.`in`(BookingStatus.PENDING.name, BookingStatus.CONFIRMED.name).and(startsAfterNow)
            BookingView.PAST -> BOOKING.STATUS.eq(BookingStatus.CONFIRMED.name).and(startsAfterNow.not())
            BookingView.CANCELLED -> BOOKING.STATUS.`in`(BookingStatus.CANCELLED.name, BookingStatus.EXPIRED.name)
        }
    }

    override fun findDetail(bookingId: Long): BookingDetailView? {
        val head = dsl.select(
            BOOKING.ID, BOOKING.MEMBER_ID, BOOKING.SCHEDULE_ID, BOOKING.STATUS, BOOKING.CANCEL_REASON, SCHEDULE.PERFORMANCE_TITLE,
            SCHEDULE.STARTS_AT, BOOKING.TOTAL_AMOUNT, BOOKING.EXPIRES_AT, BOOKING.CREATED_AT, BOOKING.PAYMENT_REQUESTED_AT,
            BOOKING.COUPON_ISSUED_ID, BOOKING.COUPON_STATE, BOOKING.DISCOUNT_AMOUNT, BOOKING.COUPON_REJECT_REASON,
        )
            .from(BOOKING)
            .join(SCHEDULE).on(SCHEDULE.SCHEDULE_ID.eq(BOOKING.SCHEDULE_ID))
            .where(BOOKING.ID.eq(bookingId))
            .fetchOne() ?: return null

        val seats = dsl.select(BOOKING_SEAT.SEAT_ID, SCHEDULE_SEAT.LABEL, BOOKING_SEAT.PRICE)
            .from(BOOKING_SEAT)
            .join(SCHEDULE_SEAT).on(
                SCHEDULE_SEAT.SCHEDULE_ID.eq(head[BOOKING.SCHEDULE_ID]).and(SCHEDULE_SEAT.SEAT_ID.eq(BOOKING_SEAT.SEAT_ID)),
            )
            .where(BOOKING_SEAT.BOOKING_ID.eq(bookingId))
            .orderBy(BOOKING_SEAT.SEAT_ID.asc())
            .fetch {
                BookingSeatResult(
                    requireNotNull(it[BOOKING_SEAT.SEAT_ID]),
                    requireNotNull(it[SCHEDULE_SEAT.LABEL]),
                    BigDecimal.valueOf(requireNotNull(it[BOOKING_SEAT.PRICE])),
                )
            }

        val listAmount = BigDecimal.valueOf(requireNotNull(head[BOOKING.TOTAL_AMOUNT]))
        val couponState = head[BOOKING.COUPON_STATE]?.let(CouponState::valueOf)
        val discount = BigDecimal.valueOf(requireNotNull(head[BOOKING.DISCOUNT_AMOUNT]))
        val applied = if (couponState == CouponState.RESERVED) discount else BigDecimal.ZERO
        val coupon = head[BOOKING.COUPON_ISSUED_ID]?.let {
            BookingCouponView(
                it,
                requireNotNull(couponState),
                discount.takeIf { couponState == CouponState.RESERVED },
                head[BOOKING.COUPON_REJECT_REASON],
            )
        }

        return BookingDetailView(
            bookingId = requireNotNull(head[BOOKING.ID]),
            memberId = requireNotNull(head[BOOKING.MEMBER_ID]),
            scheduleId = requireNotNull(head[BOOKING.SCHEDULE_ID]),
            status = requireNotNull(head[BOOKING.STATUS]),
            cancelReason = head[BOOKING.CANCEL_REASON]?.let(CancelReason::valueOf),
            performanceTitle = requireNotNull(head[SCHEDULE.PERFORMANCE_TITLE]),
            startsAt = requireNotNull(head[SCHEDULE.STARTS_AT]).toInstant(),
            totalAmount = listAmount,
            listAmount = listAmount,
            discountAmount = applied,
            payableAmount = listAmount - applied,
            coupon = coupon,
            expiresAt = requireNotNull(head[BOOKING.EXPIRES_AT]).toInstant(),
            paymentRequestedAt = head[BOOKING.PAYMENT_REQUESTED_AT]?.toInstant(),
            createdAt = requireNotNull(head[BOOKING.CREATED_AT]).toInstant(),
            seats = seats,
        )
    }
}
