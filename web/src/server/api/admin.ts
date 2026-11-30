import 'server-only';
import { ApiError } from '@/lib/problem';
import { gateway } from './gateway-client';
import {
  zAdminBookingDetailResponse,
  zAdminBookingPageResponse,
  zAdminBookingSummaryByDateResponse,
  zAdminMemberSummaryResponse,
  zAdminPerformancePage,
  zAdminPerformanceSummaryResponse,
  zAuditLogPage,
  zBookingResponse,
  zCancelPerformanceRequest,
  zChangeRoleRequest,
  zForceCancelBookingRequest,
  zMemberPage,
  zMemberResponse,
  zMemberSuspensionResponse,
  zPerformanceCancellationResponse,
  zPerformanceSuspensionResponse,
  zSuspendMemberRequest,
  zSuspendPerformanceRequest,
} from './generated/core/zod.gen';
import type {
  AdminBookingSummaryResponse,
  AdminPerformanceSummary,
  ChangeRoleRequest,
  MemberSummary,
} from './generated/core/types.gen';
import { zAdminByBookingIdResponse } from './generated/payment/zod.gen';
import {
  zAdminDailySalesStatsResponse,
  zAdminPerformanceSalesStatsResponse,
  zAdminSettlementResponse,
} from './generated/settlement/zod.gen';

import type { QueueWindow } from './generated/realtime/types.gen';
import { zQueueWindow } from './generated/realtime/zod.gen';

export const roleSchema = zChangeRoleRequest.shape.role;
export {
  zAuditLogPage as auditLogPageSchema,
  zMemberPage as adminMemberPageSchema,
  zMemberResponse as roleChangeSchema,
};

function toQuery(
  params: Record<string, string | number | readonly number[] | undefined>,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    const values = typeof value === 'object' ? value : [value];
    for (const entry of values) query.append(key, String(entry));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export function listAdminMembers(params: {
  cursor?: number;
  size?: number;
  email?: string;
  status?: MemberSummary['status'];
}) {
  return gateway.call({
    path: `/api/v1/admin/members${toQuery(params)}`,
    schema: zMemberPage,
    auth: 'required',
  });
}

const memberSummarySchema = zAdminMemberSummaryResponse.extend({
  byStatus: zAdminMemberSummaryResponse.shape.byStatus.strict(),
});

const performanceSummarySchema = zAdminPerformanceSummaryResponse.extend({
  byStatus: zAdminPerformanceSummaryResponse.shape.byStatus.strict(),
});

const bookingSummarySchema = zAdminBookingSummaryByDateResponse.extend({
  byStatus: zAdminBookingSummaryByDateResponse.shape.byStatus.strict(),
});

export function getAdminMemberSummary() {
  return gateway.call({
    path: '/api/v1/admin/members/summary',
    schema: memberSummarySchema,
    auth: 'required',
  });
}

export function getAdminPerformanceSummary() {
  return gateway.call({
    path: '/api/v1/admin/performances/summary',
    schema: performanceSummarySchema,
    auth: 'required',
  });
}

export function getAdminBookingSummary(date: string) {
  return gateway.call({
    path: `/api/v1/admin/bookings/summary${toQuery({ date })}`,
    schema: bookingSummarySchema,
    auth: 'required',
  });
}

export function listAdminSettlements(params: {
  from: string;
  to: string;
  organizerId?: number;
  performanceId?: number;
  cursor?: string;
  size?: number;
}) {
  return gateway.call({
    path: `/api/v1/admin/settlements${toQuery(params)}`,
    schema: zAdminSettlementResponse,
    auth: 'required',
    timeoutMs: 2000,
  });
}

export type SalesStatsPeriod = { from: string; to: string };

const dailySalesStatsSchema = zAdminDailySalesStatsResponse.extend({
  schedules: zAdminDailySalesStatsResponse.shape.schedules.default([]),
});

export function listAdminDailySalesStats(
  params: SalesStatsPeriod & { performanceId?: number },
) {
  return gateway.call({
    path: `/api/v1/admin/sales-stats/daily${toQuery(params)}`,
    schema: dailySalesStatsSchema,
    auth: 'required',
    timeoutMs: 2000,
  });
}

export function listAdminPerformanceSalesStats(
  params: SalesStatsPeriod & { limit?: number },
) {
  return gateway.call({
    path: `/api/v1/admin/sales-stats/performances${toQuery(params)}`,
    schema: zAdminPerformanceSalesStatsResponse,
    auth: 'required',
    timeoutMs: 2000,
  });
}

export function changeMemberRole(id: number, role: ChangeRoleRequest['role']) {
  return gateway.call({
    method: 'PUT',
    path: `/api/v1/admin/members/${id}/role`,
    body: { role },
    bodySchema: zChangeRoleRequest,
    schema: zMemberResponse,
    auth: 'required',
  });
}

export function listAuditLogs(params: {
  cursor?: number;
  size?: number;
  action?: string;
  actorId?: number;
  from?: string;
  to?: string;
}) {
  return gateway.call({
    path: `/api/v1/admin/audit-logs${toQuery(params)}`,
    schema: zAuditLogPage,
    auth: 'required',
  });
}

export function listAdminBookings(params: {
  memberId?: number;
  scheduleId?: number;
  performanceId?: number;
  status?: AdminBookingSummaryResponse['status'];
  createdFrom?: string;
  createdTo?: string;
  cursor?: number;
  size?: number;
}) {
  return gateway.call({
    path: `/api/v1/admin/bookings${toQuery(params)}`,
    schema: zAdminBookingPageResponse,
    auth: 'required',
  });
}

export function getAdminBooking(id: number) {
  return gateway.call({
    path: `/api/v1/admin/bookings/${id}`,
    schema: zAdminBookingDetailResponse,
    auth: 'required',
  });
}

export function forceCancelBooking(id: number, reason: string) {
  return gateway.call({
    method: 'POST',
    path: `/api/v1/admin/bookings/${id}/cancellation`,
    body: { reason },
    bodySchema: zForceCancelBookingRequest,
    schema: zBookingResponse,
    auth: 'required',
  });
}

export function getAdminPayment(bookingId: number) {
  return gateway.call({
    path: `/api/v1/admin/payments${toQuery({ bookingId })}`,
    schema: zAdminByBookingIdResponse,
    auth: 'required',
    timeoutMs: 2000,
  });
}

export function listAdminPerformances(params: {
  ids?: readonly number[];
  organizerId?: number;
  title?: string;
  status?: AdminPerformanceSummary['status'];
  cursor?: number;
  size?: number;
}) {
  return gateway.call({
    path: `/api/v1/admin/performances${toQuery(params)}`,
    schema: zAdminPerformancePage,
    auth: 'required',
  });
}

export function suspendMember(id: number, reason: string) {
  return gateway.call({
    method: 'PUT',
    path: `/api/v1/admin/members/${id}/suspension`,
    body: { reason },
    bodySchema: zSuspendMemberRequest,
    schema: zMemberSuspensionResponse,
    auth: 'required',
  });
}

export function reinstateMember(id: number) {
  return gateway.call({
    method: 'DELETE',
    path: `/api/v1/admin/members/${id}/suspension`,
    schema: zMemberSuspensionResponse,
    auth: 'required',
  });
}

export function suspendPerformance(id: number, reason: string) {
  return gateway.call({
    method: 'PUT',
    path: `/api/v1/admin/performances/${id}/suspension`,
    body: { reason },
    bodySchema: zSuspendPerformanceRequest,
    schema: zPerformanceSuspensionResponse,
    auth: 'required',
  });
}

export function resumePerformance(id: number) {
  return gateway.call({
    method: 'DELETE',
    path: `/api/v1/admin/performances/${id}/suspension`,
    schema: zPerformanceSuspensionResponse,
    auth: 'required',
  });
}

export function cancelPerformance(id: number, reason: string) {
  return gateway.call({
    method: 'PUT',
    path: `/api/v1/admin/performances/${id}/cancellation`,
    body: { reason },
    bodySchema: zCancelPerformanceRequest,
    schema: zPerformanceCancellationResponse,
    auth: 'required',
  });
}

function queueWindowPath(scheduleId: number) {
  return `/api/v1/admin/queues/${scheduleId}/window`;
}

export async function getQueueWindow(scheduleId: number) {
  try {
    return await gateway.call({
      path: queueWindowPath(scheduleId),
      schema: zQueueWindow,
      auth: 'required',
      timeoutMs: 2000,
    });
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 404 &&
      error.code === 'QUEUE_WINDOW_NOT_FOUND'
    )
      return null;
    throw error;
  }
}

export function putQueueWindow(scheduleId: number, window: QueueWindow) {
  return gateway.call({
    method: 'PUT',
    path: queueWindowPath(scheduleId),
    body: window,
    bodySchema: zQueueWindow,
    schema: zQueueWindow,
    auth: 'required',
  });
}

export function deleteQueueWindow(scheduleId: number) {
  return gateway.call({
    method: 'DELETE',
    path: queueWindowPath(scheduleId),
    schema: null,
    auth: 'required',
  });
}
