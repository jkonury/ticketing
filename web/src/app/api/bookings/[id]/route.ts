import { getBooking } from '@/server/api/booking';
import { toBookingAmount } from '@/server/api/booking-view';
import {
  positiveId,
  queryRoute,
  type ParamsContext,
} from '@/server/api/route-utils';

export const GET = queryRoute(
  async (_request, context: ParamsContext<'id'>) => {
    const { id } = await context.params;
    const booking = await getBooking(positiveId.parse(id));
    return Response.json({
      bookingId: booking.bookingId,
      scheduleId: booking.scheduleId,
      paymentRequestedAt: booking.paymentRequestedAt ?? null,
      expiresAt: booking.expiresAt,
      ...toBookingAmount(booking),
    });
  },
);
