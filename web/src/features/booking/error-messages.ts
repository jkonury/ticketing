import { MAX_SEATS_PER_BOOKING } from '@/lib/booking-contract';

export function bookingError(code: string): string {
  switch (code) {
    case 'SEAT_ALREADY_HELD':
      return '이미 선점된 좌석이에요. 다시 선택해 주세요.';
    case 'PERFORMANCE_SUSPENDED':
      return '판매가 중지된 공연이에요.';
    case 'PERFORMANCE_CANCELLED':
      return '취소된 공연은 예매하거나 결제할 수 없어요.';
    case 'SALES_CLOSED':
      return '이미 시작한 회차라 예매할 수 없어요.';
    case 'BOOKING_EXPIRED':
      return '선점이 만료됐어요.';
    case 'ADMISSION_TOKEN_REQUIRED':
    case 'ADMISSION_TOKEN_INVALID':
      return '입장이 만료돼서 대기열로 돌아가요.';
    case 'QUEUE_POLICY_UNAVAILABLE':
      return '대기열 적용 여부를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
    case 'RATE_LIMITED':
      return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
    case 'INVALID_BOOKING_STATE':
      return '현재 상태에서는 처리할 수 없어요.';
    case 'TOO_MANY_SEATS':
      return `좌석은 최대 ${MAX_SEATS_PER_BOOKING}개까지 선택할 수 있어요.`;
    case 'COUPON_PENDING':
      return '쿠폰 적용을 확인하는 중이에요. 잠시 후 다시 시도해 주세요.';
    case 'COUPON_CHANGE_NOT_ALLOWED':
      return '현재 상태에서는 쿠폰을 바꿀 수 없어요.';
    case 'SESSION_EXPIRED':
      return '로그인이 만료됐어요.';
    default:
      return '요청을 처리하지 못했어요. 다시 시도해 주세요.';
  }
}

const rejectReasons: Record<string, string> = {
  NOT_FOUND: '쿠폰을 찾을 수 없어요.',
  NOT_OWNER: '본인의 쿠폰이 아니에요.',
  NOT_AVAILABLE: '사용할 수 없는 쿠폰이에요.',
  OUT_OF_VALID_PERIOD: '쿠폰 유효 기간이 아니에요.',
  PERFORMANCE_MISMATCH: '이 공연에 사용할 수 없는 쿠폰이에요.',
  BELOW_MIN_ORDER_AMOUNT: '최소 주문 금액에 못 미쳐요.',
  AMOUNT_BELOW_MINIMUM: '할인 후 금액이 최소 결제 금액보다 작아요.',
};
export function couponRejectReason(reason: string | null | undefined) {
  return (reason && rejectReasons[reason]) || '쿠폰을 적용할 수 없어요.';
}
export function couponError(code: string): string {
  switch (code) {
    case 'COUPON_ALREADY_CLAIMED':
      return '이미 받은 쿠폰이에요.';
    case 'COUPON_NOT_ISSUABLE':
      return '지금은 받을 수 없는 쿠폰이에요.';
    case 'COUPON_NOT_FOUND':
      return '쿠폰을 찾을 수 없어요.';
    default:
      return bookingError(code);
  }
}
