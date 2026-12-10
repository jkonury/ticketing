import { describe, expect, it } from 'vitest';
import { bookingAmountSchema } from '@/lib/booking-contract';
import { toBookingAmount } from './booking-view';

const detail = {
  bookingId: 7,
  scheduleId: 5,
  status: 'PENDING',
  createdAt: '2026-01-01T00:00:00Z',
  expiresAt: '2026-01-01T00:05:00Z',
  startsAt: '2026-02-01T00:00:00Z',
  performanceTitle: '공연',
  totalAmount: 10000,
  listAmount: 10000,
  discountAmount: 1000,
  payableAmount: 9000,
  seats: [{ seatId: 1, label: 'A 1-1', price: 10000 }],
  coupon: {
    issuedCouponId: 2,
    state: 'RESERVED' as const,
    discountAmount: 1000,
  },
};

describe('toBookingAmount', () => {
  it('금액과 쿠폰 상태만 골라 계약 형식으로 바꾼다', () => {
    const amount = toBookingAmount(detail);

    expect(amount).toEqual({
      status: 'PENDING',
      listAmount: 10000,
      discountAmount: 1000,
      payableAmount: 9000,
      coupon: detail.coupon,
    });
    expect(bookingAmountSchema.parse(amount)).toEqual(amount);
  });

  it('쿠폰이 없으면 coupon을 null로 채운다', () => {
    expect(toBookingAmount({ ...detail, coupon: undefined }).coupon).toBeNull();
    expect(toBookingAmount({ ...detail, coupon: null }).coupon).toBeNull();
  });
});
