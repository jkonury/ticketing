import 'server-only';

import { seoulDate } from '@/lib/datetime';
import {
  getAdminBookingSummary,
  getAdminMemberSummary,
  getAdminPerformanceSummary,
  listAdminSettlements,
  listAuditLogs,
} from '@/server/api/admin';
import { optional } from './section';

export async function getAdminDashboard(now = new Date()) {
  const today = seoulDate(now);
  const yesterday = seoulDate(new Date(now.getTime() - 86_400_000));

  const [performances, members, bookings, settlement, auditLogs] =
    await Promise.all([
      optional(
        getAdminPerformanceSummary().then(({ byStatus }) => byStatus),
        true,
      ),
      optional(
        getAdminMemberSummary().then(({ byStatus }) => byStatus),
        true,
      ),
      optional(
        getAdminBookingSummary(today).then(({ byStatus }) => byStatus),
        true,
      ),
      optional(
        listAdminSettlements({ from: yesterday, to: yesterday, size: 1 }).then(
          ({ totals }) => totals,
        ),
        true,
      ),
      optional(
        listAuditLogs({ size: 5 }).then(({ items }) => items),
        true,
      ),
    ]);

  return {
    today,
    yesterday,
    performances,
    members,
    bookings,
    settlement,
    auditLogs,
  };
}
