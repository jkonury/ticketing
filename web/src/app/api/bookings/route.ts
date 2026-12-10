import { z } from 'zod';
import { MAX_SEATS_PER_BOOKING } from '@/lib/booking-contract';
import { assertSameOrigin } from '@/server/auth/csrf';
import { createBooking } from '@/server/api/booking';
import { errorResponse, positiveId } from '@/server/api/route-utils';
const schema = z.object({
  scheduleId: positiveId,
  seatIds: z.array(positiveId).min(1).max(MAX_SEATS_PER_BOOKING),
  admissionToken: z.string().min(1).optional(),
  idempotencyKey: z.string().min(1).max(100),
});
export async function POST(request: Request) {
  try {
    assertSameOrigin(request.headers);
    const booking = await createBooking(schema.parse(await request.json()));
    return Response.json({ ...booking, serverTime: new Date().toISOString() });
  } catch (error) {
    return errorResponse(error);
  }
}
