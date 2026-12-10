import { getBooking } from '@/server/api/booking';
import { toBookingAmount } from '@/server/api/booking-view';
import { errorResponse, positiveId } from '@/server/api/route-utils';
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const booking = await getBooking(positiveId.parse(id));
    return Response.json({
      bookingId: booking.bookingId,
      scheduleId: booking.scheduleId,
      paymentRequestedAt: booking.paymentRequestedAt ?? null,
      expiresAt: booking.expiresAt,
      ...toBookingAmount(booking),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
