import 'server-only';
import { ApiError } from '@/lib/problem';
import type { Section } from '@/lib/section';
import {
  listAdminDailySalesStats,
  listAdminPerformances,
  listAdminPerformanceSalesStats,
  type SalesStatsPeriod,
} from '@/server/api/admin';
import { optional } from './section';

type InvalidPeriod = { status: 'invalid-period' };

async function salesSection<T>(
  request: Promise<T>,
): Promise<Section<T> | InvalidPeriod> {
  const result = await optional(
    request.catch((error: unknown) => {
      if (
        error instanceof ApiError &&
        error.status === 400 &&
        error.code === 'INVALID_SALES_STATS_PERIOD'
      ) {
        return null;
      }
      throw error;
    }),
    true,
  );
  if (result.status === 'unavailable') return result;
  if (result.data === null) return { status: 'invalid-period' };
  return { status: 'ok', data: result.data };
}

export async function getAdminSales(
  params: SalesStatsPeriod & { performanceId?: number },
) {
  const { from, to, performanceId } = params;
  const [daily, ranking] = await Promise.all([
    salesSection(listAdminDailySalesStats(params)),
    salesSection(listAdminPerformanceSalesStats({ from, to })),
  ]);
  if (
    daily.status === 'invalid-period' ||
    ranking.status === 'invalid-period'
  ) {
    return { status: 'invalid-period' } as const;
  }

  const ranked = ranking.status === 'ok' ? ranking.data.items : [];
  const ids = new Set(ranked.map((item) => item.performanceId));
  if (performanceId !== undefined) ids.add(performanceId);

  const titles = new Map<number, string>();
  if (ids.size > 0) {
    const performances = await optional(
      listAdminPerformances({ ids: [...ids], size: ids.size }),
      true,
    );
    if (performances.status === 'ok') {
      for (const { id, title } of performances.data.items)
        titles.set(id, title);
    }
  }
  return {
    status: 'ok',
    daily,
    ranking:
      ranking.status === 'ok'
        ? {
            status: 'ok',
            data: ranked.map((item) => ({
              ...item,
              title: titles.get(item.performanceId),
            })),
          }
        : ranking,
    performanceTitle:
      performanceId === undefined ? undefined : titles.get(performanceId),
  } as const;
}
