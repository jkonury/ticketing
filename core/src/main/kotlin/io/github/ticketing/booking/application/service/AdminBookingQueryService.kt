package io.github.ticketing.booking.application.service

import io.github.ticketing.booking.application.port.provided.AdminBookingFilter
import io.github.ticketing.booking.application.port.provided.AdminBookingPage
import io.github.ticketing.booking.application.port.provided.AdminBookingQueryUseCase
import io.github.ticketing.booking.application.port.provided.BookingDetailView
import io.github.ticketing.booking.application.port.required.AdminBookingQueryPort
import io.github.ticketing.booking.application.port.required.BookingQueryPort
import io.github.ticketing.booking.domain.BookingStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.ZoneId

@Service
@Transactional(readOnly = true)
class AdminBookingQueryService(private val queries: AdminBookingQueryPort, private val details: BookingQueryPort) :
    AdminBookingQueryUseCase {
    override fun list(filter: AdminBookingFilter): AdminBookingPage {
        if (filter.createdFrom != null && filter.createdTo != null && filter.createdFrom > filter.createdTo) {
            throw InvalidBookingPeriodException()
        }
        return queries.findBookings(filter)
    }

    override fun countByStatus(date: LocalDate): Map<BookingStatus, Long> {
        val start = date.atStartOfDay(SEOUL).toInstant()
        val end = date.plusDays(1).atStartOfDay(SEOUL).toInstant()
        return queries.countByStatus(start, end)
    }

    override fun detail(bookingId: Long): BookingDetailView = details.findDetail(bookingId) ?: throw BookingNotFoundException()
}

private val SEOUL = ZoneId.of("Asia/Seoul")
