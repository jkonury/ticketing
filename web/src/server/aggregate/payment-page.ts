import 'server-only';
import { getBooking } from '@/server/api/booking';
import { getPerformance, getSchedule } from '@/server/api/catalog';
import { optional } from './section';

const OPTIONAL_TIMEOUT_MS = 1500;

export type PaymentPageView = Awaited<ReturnType<typeof getPaymentPage>>;

export async function getPaymentPage(id: number) {
  const booking = await getBooking(id);
  const schedule = await optional(
    getSchedule(booking.scheduleId, OPTIONAL_TIMEOUT_MS),
    true,
  );
  const performance =
    schedule.status === 'ok'
      ? await optional(
          getPerformance(schedule.data.performanceId, OPTIONAL_TIMEOUT_MS),
          true,
        )
      : undefined;
  return {
    booking: {
      bookingId: booking.bookingId,
      status: booking.status,
      paymentRequestedAt: booking.paymentRequestedAt ?? null,
      expiresAt: booking.expiresAt,
      serverTime: new Date().toISOString(),
      totalAmount: booking.totalAmount,
      seats: booking.seats,
    },
    initialAmount: {
      listAmount: booking.listAmount,
      discountAmount: booking.discountAmount,
      payableAmount: booking.payableAmount,
      coupon: booking.coupon,
    },
    schedule: {
      id: booking.scheduleId,
      performanceTitle: booking.performanceTitle,
      startsAt: booking.startsAt,
      performance:
        performance?.status === 'ok'
          ? {
              id: performance.data.id,
              posterUrl: performance.data.posterUrl,
              venueName: performance.data.venueName,
            }
          : undefined,
    },
  };
}
