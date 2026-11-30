import { seoulDate, seoulLocalToInstant } from '@/lib/datetime';

export function parsePositiveId(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function readDateFilter(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return seoulLocalToInstant(value);
  } catch {
    return undefined;
  }
}

export function readSearchParam(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

export function readSettlementFilters(
  params: Record<string, string | string[] | undefined>,
  now = new Date(),
) {
  const sixDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const organizerId = parsePositiveId(params.organizerId);
  const performanceId = parsePositiveId(params.performanceId);
  const cursor = readSearchParam(params.cursor).trim();

  return {
    from: readSearchParam(params.from).trim() || seoulDate(sixDaysAgo),
    to: readSearchParam(params.to).trim() || seoulDate(now),
    ...(organizerId !== undefined && { organizerId }),
    ...(performanceId !== undefined && { performanceId }),
    ...(cursor && { cursor }),
  };
}

export function readSalesStatsFilters(
  params: Record<string, string | string[] | undefined>,
  now = new Date(),
) {
  const dayInMs = 24 * 60 * 60 * 1000;
  const yesterday = new Date(now.getTime() - dayInMs);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * dayInMs);
  const performanceId = parsePositiveId(params.performanceId);

  return {
    from: readSearchParam(params.from).trim() || seoulDate(thirtyDaysAgo),
    to: readSearchParam(params.to).trim() || seoulDate(yesterday),
    ...(performanceId !== undefined && { performanceId }),
  };
}
