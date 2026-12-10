import { z } from 'zod';
import { requestPayment } from '@/server/api/booking';
import {
  mutationRoute,
  positiveId,
  type ParamsContext,
} from '@/server/api/route-utils';

export const POST = mutationRoute(
  async (request, context: ParamsContext<'id'>) => {
    const { id } = await context.params;
    const body = z
      .object({ idempotencyKey: z.string().min(1).max(100) })
      .parse(await request.json());
    return Response.json(
      await requestPayment(positiveId.parse(id), body.idempotencyKey),
      { status: 202 },
    );
  },
);
