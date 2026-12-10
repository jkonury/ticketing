import { enterQueue } from '@/server/api/queue';
import {
  mutationRoute,
  positiveId,
  type ParamsContext,
} from '@/server/api/route-utils';

export const POST = mutationRoute(
  async (_request, context: ParamsContext<'scheduleId'>) => {
    const { scheduleId } = await context.params;
    return Response.json(await enterQueue(positiveId.parse(scheduleId)));
  },
);
