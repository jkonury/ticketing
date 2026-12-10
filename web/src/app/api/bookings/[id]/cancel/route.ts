import { cancelBooking } from '@/server/api/booking';
import {
  mutationRoute,
  positiveId,
  type ParamsContext,
} from '@/server/api/route-utils';

export const POST = mutationRoute(
  async (_request, context: ParamsContext<'id'>) => {
    const { id } = await context.params;
    return Response.json(await cancelBooking(positiveId.parse(id)));
  },
);
