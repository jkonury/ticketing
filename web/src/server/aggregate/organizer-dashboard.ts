import 'server-only';
// 부가: 판매 현황과 정산. 둘 다 실패하면 전체 실패.
import { getSales } from '@/server/api/booking';
import { getSettlements } from '@/server/api/settlement';
import { optional } from './section';
import { ApiError } from '@/lib/problem';
type DateRange = { from: string; to: string };
type SettlementRows = Awaited<ReturnType<typeof getSettlements>>;
function toSettlementView(items: SettlementRows) {
  return items.map((item) => ({
    date: item.settlementDate,
    performanceId: item.performanceId,
    saleCount: item.saleCount,
    saleAmount: item.saleAmount,
    refundCount: item.refundCount,
    refundAmount: item.refundAmount,
    netAmount: item.netAmount,
    feeRate: item.feeRate,
    feeAmount: item.feeAmount,
    payoutAmount: item.payoutAmount,
  }));
}
/**
 * `range`는 정산 표의 조회 기간이고, `recentRange`는 지표 카드의 최근 7일 정산 합계다.
 * 두 기간이 같으면 정산을 한 번만 조회한다. 최근 7일 조회만 실패해도 나머지 화면은 유지한다.
 */
export async function getOrganizerDashboard(
  range: DateRange,
  recentRange: DateRange = range,
) {
  const sameRange =
    recentRange.from === range.from && recentRange.to === range.to;
  const [sales, settlements, recent] = await Promise.all([
    optional(getSales(), true),
    optional(getSettlements(range), true),
    sameRange ? null : optional(getSettlements(recentRange)),
  ]);
  const recentSettlements = sameRange ? settlements : recent;
  if (sales.status === 'unavailable' && settlements.status === 'unavailable')
    throw new ApiError(502, 'UPSTREAM_UNAVAILABLE');
  const totals = new Map<
    number,
    {
      performanceId: number;
      title: string;
      totalSeats: number;
      soldSeats: number;
      amount: number;
    }
  >();
  if (sales.status === 'ok')
    for (const item of sales.data) {
      const total = totals.get(item.performanceId) ?? {
        performanceId: item.performanceId,
        title: item.performanceTitle,
        totalSeats: 0,
        soldSeats: 0,
        amount: 0,
      };
      total.totalSeats += item.totalSeats;
      total.soldSeats += item.soldSeats;
      total.amount += item.confirmedAmount;
      totals.set(item.performanceId, total);
    }
  return {
    schedules: sales.status === 'ok' ? sales.data : [],
    sales:
      sales.status === 'ok'
        ? { status: 'ok' as const, data: Array.from(totals.values()) }
        : sales,
    settlements:
      settlements.status === 'ok'
        ? { status: 'ok' as const, data: toSettlementView(settlements.data) }
        : settlements,
    recentSettlements:
      recentSettlements?.status === 'ok'
        ? {
            status: 'ok' as const,
            data: toSettlementView(recentSettlements.data),
          }
        : { status: 'unavailable' as const },
  };
}
export type OrganizerDashboardView = Awaited<
  ReturnType<typeof getOrganizerDashboard>
>;
