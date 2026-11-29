import 'server-only';

import { getQueueWindow } from '@/server/api/admin';
import { getPerformance } from '@/server/api/catalog';
import { optional } from './section';

// 핵심은 공개 공연의 회차 목록이다. 기간 조회는 회차마다 실패할 수 있다.
export async function getAdminPerformanceSchedules(id: number) {
  const performance = await getPerformance(id);
  const schedules = await Promise.all(
    performance.schedules.map(async ({ id, startsAt }) => ({
      id,
      startsAt,
      window: await optional(getQueueWindow(id), true),
    })),
  );
  return { title: performance.title, schedules };
}
