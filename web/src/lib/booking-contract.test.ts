import { describe, expect, it } from 'vitest';
import { bookingAmountSchema, MAX_SEATS_PER_BOOKING } from './booking-contract';

const amount = {
  status: 'PENDING',
  listAmount: 10000,
  discountAmount: 1000,
  payableAmount: 9000,
  coupon: { issuedCouponId: 2, state: 'RESERVED', discountAmount: 1000 },
};

describe('bookingAmountSchema', () => {
  it('금액 필드와 coupon이 모두 있어야 한다', () => {
    expect(bookingAmountSchema.safeParse(amount).success).toBe(true);
    for (const key of Object.keys(amount)) {
      const rest = Object.fromEntries(
        Object.entries(amount).filter(([name]) => name !== key),
      );
      expect(bookingAmountSchema.safeParse(rest).success, key).toBe(false);
    }
  });

  it('쿠폰이 없으면 coupon은 null이다', () => {
    expect(
      bookingAmountSchema.parse({ ...amount, coupon: null }).coupon,
    ).toBeNull();
  });

  it('쿠폰 거절 사유와 할인액은 없어도 된다', () => {
    expect(
      bookingAmountSchema.safeParse({
        ...amount,
        coupon: { issuedCouponId: 2, state: 'RESERVING' },
      }).success,
    ).toBe(true);
  });
});

describe('MAX_SEATS_PER_BOOKING', () => {
  it('한 번에 예매할 수 있는 좌석은 4석이다', () => {
    expect(MAX_SEATS_PER_BOOKING).toBe(4);
  });
});
