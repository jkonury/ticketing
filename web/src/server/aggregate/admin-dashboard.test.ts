import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/problem';
import {
  getAdminBookingSummary,
  getAdminMemberSummary,
  getAdminPerformanceSummary,
  listAdminSettlements,
  listAuditLogs,
} from '@/server/api/admin';
import { SessionExpiredError } from '@/server/api/gateway-client';
import { getAdminDashboard } from './admin-dashboard';

vi.mock('@/server/api/admin', () => ({
  getAdminBookingSummary: vi.fn(),
  getAdminMemberSummary: vi.fn(),
  getAdminPerformanceSummary: vi.fn(),
  listAdminSettlements: vi.fn(),
  listAuditLogs: vi.fn(),
}));

const now = new Date('2026-11-29T15:00:00Z');
const performances = { ACTIVE: 4, SUSPENDED: 1, CANCELLED: 0 };
const members = { ACTIVE: 8, SUSPENDED: 2 };
const bookings = { PENDING: 2, CONFIRMED: 3, EXPIRED: 1, CANCELLED: 0 };
const totals = {
  saleCount: 5,
  saleAmount: 100000,
  refundCount: 1,
  refundAmount: 20000,
  netAmount: 80000,
  feeAmount: 8000,
  payoutAmount: 72000,
};
const auditLogs = [
  {
    id: 5,
    action: 'MEMBER_ROLE_CHANGED',
    targetType: 'MEMBER',
    targetId: '1',
    detail: { from: 'USER', to: 'ORGANIZER' },
    occurredAt: '2026-11-29T14:00:00Z',
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAdminPerformanceSummary).mockResolvedValue({
    byStatus: performances,
  });
  vi.mocked(getAdminMemberSummary).mockResolvedValue({ byStatus: members });
  vi.mocked(getAdminBookingSummary).mockResolvedValue({
    date: '2026-11-30',
    byStatus: bookings,
  });
  vi.mocked(listAdminSettlements).mockResolvedValue({ items: [], totals });
  vi.mocked(listAuditLogs).mockResolvedValue({ items: auditLogs });
});

describe('관리자 대시보드 조합', () => {
  it('모든 조회 결과를 카드별로 반환한다', async () => {
    await expect(getAdminDashboard(now)).resolves.toEqual({
      today: '2026-11-30',
      yesterday: '2026-11-29',
      performances: { status: 'ok', data: performances },
      members: { status: 'ok', data: members },
      bookings: { status: 'ok', data: bookings },
      settlement: { status: 'ok', data: totals },
      auditLogs: { status: 'ok', data: auditLogs },
    });
    expect(listAuditLogs).toHaveBeenCalledExactlyOnceWith({ size: 5 });
  });

  it('실패한 카드만 조회 실패로 표시한다', async () => {
    vi.mocked(getAdminMemberSummary).mockRejectedValue(new ApiError(504));
    vi.mocked(listAdminSettlements).mockRejectedValue(new ApiError(503));

    await expect(getAdminDashboard(now)).resolves.toMatchObject({
      performances: { status: 'ok', data: performances },
      members: { status: 'unavailable' },
      bookings: { status: 'ok', data: bookings },
      settlement: { status: 'unavailable' },
      auditLogs: { status: 'ok', data: auditLogs },
    });
  });

  it('세션 만료를 전파한다', async () => {
    vi.mocked(listAuditLogs).mockRejectedValue(new SessionExpiredError());

    await expect(getAdminDashboard(now)).rejects.toBeInstanceOf(
      SessionExpiredError,
    );
  });

  it.each([
    ['2026-11-29T14:59:59.999Z', '2026-11-29', '2026-11-28'],
    ['2026-11-29T15:00:00Z', '2026-11-30', '2026-11-29'],
  ])(
    '서울 자정 기준으로 %s의 오늘과 어제를 계산한다',
    async (value, today, yesterday) => {
      await getAdminDashboard(new Date(value));

      expect(getAdminBookingSummary).toHaveBeenCalledExactlyOnceWith(today);
      expect(listAdminSettlements).toHaveBeenCalledExactlyOnceWith({
        from: yesterday,
        to: yesterday,
        size: 1,
      });
    },
  );
});
