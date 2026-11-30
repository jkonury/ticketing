import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/problem';
import {
  listAdminDailySalesStats,
  listAdminPerformances,
  listAdminPerformanceSalesStats,
} from '@/server/api/admin';
import { SessionExpiredError } from '@/server/api/gateway-client';
import { getAdminSales } from './admin-sales';

vi.mock('@/server/api/admin', () => ({
  listAdminDailySalesStats: vi.fn(),
  listAdminPerformances: vi.fn(),
  listAdminPerformanceSalesStats: vi.fn(),
}));

const period = { from: '2026-11-01', to: '2026-11-30' };
const totals = {
  saleCount: 2,
  seatCount: 3,
  unknownSeatSaleCount: 1,
  saleAmount: 25000,
  refundCount: 1,
  refundAmount: 5000,
  netAmount: 20000,
};
const daily = {
  items: [{ ...totals, date: '2026-11-01' }],
  schedules: [{ ...totals, scheduleId: 11 }],
};
const ranked = { ...totals, performanceId: 3, organizerId: 9 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listAdminDailySalesStats).mockResolvedValue(daily);
  vi.mocked(listAdminPerformanceSalesStats).mockResolvedValue({
    items: [ranked],
  });
  vi.mocked(listAdminPerformances).mockResolvedValue({
    items: [3, 7].map((id) => ({
      id,
      title: `공연 ${id}`,
      organizerId: 9,
      venueName: '공연장',
      status: 'ACTIVE',
      createdAt: '2026-10-01T00:00:00Z',
    })),
  });
});

describe('관리자 판매 통계 조합', () => {
  it('일별 추이와 순위를 병렬로 조회하고 순위와 선택 공연의 제목을 한 번에 조회한다', async () => {
    const request = getAdminSales({ ...period, performanceId: 7 });
    expect(listAdminDailySalesStats).toHaveBeenCalledExactlyOnceWith({
      ...period,
      performanceId: 7,
    });
    expect(listAdminPerformanceSalesStats).toHaveBeenCalledExactlyOnceWith(
      period,
    );
    expect(listAdminPerformances).not.toHaveBeenCalled();
    await expect(request).resolves.toEqual({
      status: 'ok',
      daily: { status: 'ok', data: daily },
      ranking: { status: 'ok', data: [{ ...ranked, title: '공연 3' }] },
      performanceTitle: '공연 7',
    });
    expect(listAdminPerformances).toHaveBeenCalledExactlyOnceWith({
      ids: [3, 7],
      size: 2,
    });
  });

  it('제목 조회만 실패하면 ID를 표시할 수 있게 통계를 반환한다', async () => {
    vi.mocked(listAdminPerformances).mockRejectedValue(new ApiError(503));

    await expect(
      getAdminSales({ ...period, performanceId: 3 }),
    ).resolves.toMatchObject({
      status: 'ok',
      daily: { status: 'ok', data: daily },
      ranking: { status: 'ok', data: [ranked] },
    });
    expect(listAdminPerformances).toHaveBeenCalledExactlyOnceWith({
      ids: [3],
      size: 1,
    });
  });

  it('순위만 실패하면 일별 추이와 선택 공연 제목은 반환한다', async () => {
    vi.mocked(listAdminPerformanceSalesStats).mockRejectedValue(
      new ApiError(503),
    );

    await expect(
      getAdminSales({ ...period, performanceId: 7 }),
    ).resolves.toMatchObject({
      status: 'ok',
      daily: { status: 'ok', data: daily },
      ranking: { status: 'unavailable' },
      performanceTitle: '공연 7',
    });
  });

  it('기간 오류를 전달한다', async () => {
    vi.mocked(listAdminDailySalesStats).mockRejectedValue(
      new ApiError(400, 'INVALID_SALES_STATS_PERIOD'),
    );

    await expect(getAdminSales(period)).resolves.toEqual({
      status: 'invalid-period',
    });
    expect(listAdminPerformances).not.toHaveBeenCalled();
  });

  it.each([
    listAdminDailySalesStats,
    listAdminPerformanceSalesStats,
    listAdminPerformances,
  ])('통계 또는 제목 조회의 세션 만료를 전파한다', async (query) => {
    vi.mocked(query).mockRejectedValue(new SessionExpiredError());

    await expect(getAdminSales(period)).rejects.toBeInstanceOf(
      SessionExpiredError,
    );
  });
});
