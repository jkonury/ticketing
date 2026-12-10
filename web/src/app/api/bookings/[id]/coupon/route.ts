import { z } from 'zod';
import { toBookingAmount } from '@/server/api/booking-view';
import { applyBookingCoupon, removeBookingCoupon } from '@/server/api/coupon';
import {
  mutationRoute,
  positiveId,
  type ParamsContext,
} from '@/server/api/route-utils';

export const PUT = mutationRoute(
  async (request, context: ParamsContext<'id'>) => {
    const { id } = await context.params;
    const body = z
      .object({ issuedCouponId: positiveId })
      .parse(await request.json());
    return Response.json(
      toBookingAmount(
        await applyBookingCoupon(positiveId.parse(id), body.issuedCouponId),
      ),
    );
  },
);

export const DELETE = mutationRoute(
  async (_request, context: ParamsContext<'id'>) => {
    const { id } = await context.params;
    return Response.json(
      toBookingAmount(await removeBookingCoupon(positiveId.parse(id))),
    );
  },
);
