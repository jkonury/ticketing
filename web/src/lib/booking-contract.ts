import { z } from 'zod';

/** 한 번에 예매할 수 있는 최대 좌석 수. BFF 요청 검증과 좌석 선택 화면이 함께 쓴다. */
export const MAX_SEATS_PER_BOOKING = 4;

export const couponStateSchema = z.object({
  issuedCouponId: z.number(),
  state: z.enum(['RESERVING', 'RESERVED', 'REJECTED']),
  discountAmount: z.number().nullish(),
  rejectReason: z.string().nullish(),
});

/**
 * 예매 금액 응답. 결제 화면 초기 값과 예매 조회·쿠폰 적용·해제 Route가 같은 형식을 쓴다.
 * 쿠폰을 쓰지 않으면 `coupon`만 null이고 나머지는 항상 채워진다.
 */
export const bookingAmountSchema = z.object({
  status: z.string(),
  listAmount: z.number(),
  discountAmount: z.number(),
  payableAmount: z.number(),
  coupon: couponStateSchema.nullable(),
});
export type BookingAmount = z.infer<typeof bookingAmountSchema>;
