import { getQueue, leaveQueue } from '@/server/api/queue';
import {
  mutationRoute,
  positiveId,
  queryRoute,
  type ParamsContext,
} from '@/server/api/route-utils';

export const GET = queryRoute(
  async (_request, context: ParamsContext<'scheduleId'>) => {
    const { scheduleId } = await context.params;
    return Response.json(await getQueue(positiveId.parse(scheduleId)));
  },
);

export const DELETE = mutationRoute(
  async (_request, context: ParamsContext<'scheduleId'>) => {
    const { scheduleId } = await context.params;
    await leaveQueue(positiveId.parse(scheduleId));
    return new Response(null, { status: 204 });
  },
);
