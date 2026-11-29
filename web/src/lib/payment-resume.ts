export function canResumePayment(
  booking: {
    status: string;
    expiresAt: string;
    paymentRequestedAt?: string | null;
  },
  serverTime: string,
) {
  return (
    booking.status === 'PENDING' &&
    booking.paymentRequestedAt == null &&
    Date.parse(serverTime) < Date.parse(booking.expiresAt)
  );
}
