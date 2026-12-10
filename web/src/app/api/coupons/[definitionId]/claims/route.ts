import { claimCoupon } from '@/server/api/coupon';
import {
  mutationRoute,
  positiveId,
  type ParamsContext,
} from '@/server/api/route-utils';

export const POST = mutationRoute(
  async (_request, context: ParamsContext<'definitionId'>) => {
    const { definitionId } = await context.params;
    return Response.json(await claimCoupon(positiveId.parse(definitionId)), {
      status: 201,
    });
  },
);
