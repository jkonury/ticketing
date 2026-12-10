import { listMyCoupons } from '@/server/api/coupon';
import { queryRoute } from '@/server/api/route-utils';

export const GET = queryRoute(async () => Response.json(await listMyCoupons()));
