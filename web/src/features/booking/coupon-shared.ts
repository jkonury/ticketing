import { z } from 'zod';

export const POLL_INTERVAL_MS = 1000;
export const POLL_MAX_ATTEMPTS = 15;

export const myCouponsSchema = z.array(
  z.object({
    id: z.number(),
    status: z.string(),
    definition: z.object({
      name: z.string(),
      validFrom: z.string(),
      validUntil: z.string(),
      performanceId: z.number().nullable(),
    }),
  }),
);
export type MyCoupon = z.infer<typeof myCouponsSchema>[number];
