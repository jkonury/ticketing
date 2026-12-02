package io.github.ticketing.booking.application.port.required

import io.github.ticketing.booking.application.port.provided.BookingDetailView
import io.github.ticketing.booking.application.port.provided.BookingPage
import io.github.ticketing.booking.application.port.provided.BookingView
import java.time.Instant

interface BookingQueryPort {
    fun findUpcomingScheduleIds(now: Instant, afterId: Long?, limit: Int): List<Long>

    fun findSeatIds(scheduleId: Long): List<Long>

    fun findSoldSeatIds(scheduleId: Long): Set<Long>

    fun findSweepCandidateIds(cutoff: Instant, paymentCutoff: Instant, afterId: Long?, limit: Int): List<Long>

    fun findMyBookings(memberId: Long, cursor: Long?, size: Int, performanceId: Long?, view: BookingView?, now: Instant): BookingPage

    fun findDetail(bookingId: Long): BookingDetailView?
}
