import { z } from 'zod';
import { seoulDate, seoulLocalToInstant } from '@/lib/datetime';

export function parsePositiveId(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/** 폼·검색 파라미터의 양의 정수 ID. 공백·부호·지수 표기는 받지 않는다. */
export const positiveIdField = z
  .string()
  .transform(parsePositiveId)
  .pipe(z.int().positive());

type PageFilterValue = string | number | null | undefined;

/**
 * 목록의 다음 페이지 주소. 비어 있는 필터는 생략하고 필터 순서를 지킨 뒤 커서를 붙인다.
 * 필터에는 현재 커서를 넣지 않는다.
 */
export function nextPageHref(
  path: string,
  filters: Record<string, PageFilterValue>,
  cursor: string | number,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value !== undefined && value !== null && value !== '')
      query.set(key, String(value));
  query.set('cursor', String(cursor));
  return `${path}?${query}`;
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
