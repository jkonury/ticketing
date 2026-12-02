package io.github.ticketing.booking.application.port.provided

/** 내 예매 목록의 구분. 현재 시각 기준 회차 시작 전후와 예매 상태로 나눈다. */
enum class BookingView {
    /** 결제 대기·확정 예매이면서 회차 시작이 현재 이후다. */
    UPCOMING,

    /** 확정 예매이면서 회차 시작이 현재 이전이거나 같다. */
    PAST,

    /** 취소·만료된 예매다. */
    CANCELLED,
}

interface BookingQueryUseCase {
    fun myBookings(memberId: Long, cursor: Long?, size: Int, performanceId: Long?, view: BookingView? = null): BookingPage

    /** 본인 예매가 아니면 존재를 감추기 위해 없는 것과 같게 취급한다. */
    fun detail(memberId: Long, bookingId: Long): BookingDetailView

    companion object {
        const val DEFAULT_PAGE_SIZE = 20
        const val MAX_PAGE_SIZE = 50
    }
}
