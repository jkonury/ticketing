package io.github.ticketing.booking.application.port.required

import io.github.ticketing.booking.application.port.provided.AdminBookingFilter
import io.github.ticketing.booking.application.port.provided.AdminBookingPage
import io.github.ticketing.booking.domain.BookingStatus
import java.time.Instant

interface AdminBookingQueryPort {
    fun countByStatus(start: Instant, end: Instant): Map<BookingStatus, Long>

    fun findBookings(filter: AdminBookingFilter): AdminBookingPage
}
