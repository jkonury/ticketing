import 'server-only';
import type { BookingAmount } from '@/lib/booking-contract';
import type { getBooking } from './booking';

/** 백엔드 예매 상세에서 브라우저에 내보낼 금액 정보만 고른다. */
export function toBookingAmount(
  detail: Awaited<ReturnType<typeof getBooking>>,
): BookingAmount {
  return {
    status: detail.status,
    listAmount: detail.listAmount ?? detail.totalAmount,
    discountAmount: detail.discountAmount ?? 0,
    payableAmount: detail.payableAmount ?? detail.totalAmount,
    coupon: detail.coupon ?? null,
  };
}
