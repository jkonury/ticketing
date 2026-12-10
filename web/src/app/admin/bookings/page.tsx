import { Suspense } from 'react';
import Link from 'next/link';
import { RouteLoading } from '@/components/route-loading';
import { Page, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClassName } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import {
  parsePositiveId,
  readDateFilter,
  readSearchParam,
} from '@/features/admin/admin-filters';
import {
  bookingStatuses,
  parseBookingStatus,
} from '@/features/admin/booking-status';
import { formatSeoul } from '@/lib/datetime';
import { listAdminBookings } from '@/server/api/admin';
import { withSessionRedirect } from '@/server/auth/require-user';
import { formatWon } from '@/lib/money';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function Route({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Bookings searchParams={searchParams} />
    </Suspense>
  );
}

async function Bookings({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const memberId = parsePositiveId(params.memberId);
  const scheduleId = parsePositiveId(params.scheduleId);
  const performanceId = parsePositiveId(params.performanceId);
  const status = parseBookingStatus(readSearchParam(params.status));
  const from = readSearchParam(params.createdFrom);
  const to = readSearchParam(params.createdTo);
  const createdFrom = readDateFilter(from);
  const createdTo = readDateFilter(to);
  const invalidPeriod = Boolean(
    (from && !createdFrom) ||
    (to && !createdTo) ||
    (createdFrom && createdTo && createdFrom > createdTo),
  );
  const page = invalidPeriod
    ? null
    : await withSessionRedirect(() =>
        listAdminBookings({
          memberId,
          scheduleId,
          performanceId,
          status,
          createdFrom,
          createdTo,
          cursor: parsePositiveId(params.cursor),
        }),
      );
  const next = new URLSearchParams();
  if (memberId !== undefined) next.set('memberId', String(memberId));
  if (scheduleId !== undefined) next.set('scheduleId', String(scheduleId));
  if (performanceId !== undefined)
    next.set('performanceId', String(performanceId));
  if (status) next.set('status', status);
  if (from) next.set('createdFrom', from);
  if (to) next.set('createdTo', to);
  if (page && page.nextCursor != null)
    next.set('cursor', String(page.nextCursor));

  return (
    <Page>
      <PageHeader title="예매 관리" />
      <form className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,1fr))_repeat(2,minmax(16rem,2fr))_auto]">
        <Field label="회원 ID" className="min-w-0">
          {(control) => (
            <Input
              {...control}
              name="memberId"
              type="number"
              min={1}
              defaultValue={memberId}
            />
          )}
        </Field>
        <Field label="회차 ID" className="min-w-0">
          {(control) => (
            <Input
              {...control}
              name="scheduleId"
              type="number"
              min={1}
              defaultValue={scheduleId}
            />
          )}
        </Field>
        <Field label="공연 ID" className="min-w-0">
          {(control) => (
            <Input
              {...control}
              name="performanceId"
              type="number"
              min={1}
              defaultValue={performanceId}
            />
          )}
        </Field>
        <Field label="예매 상태" className="min-w-0">
          {(control) => (
            <Select {...control} name="status" defaultValue={status ?? ''}>
              <option value="">전체</option>
              {Object.entries(bookingStatuses).map(([code, item]) => (
                <option key={code} value={code}>
                  {item.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="생성 시작 (KST)"
          className="col-span-2 min-w-0 xl:col-span-1"
        >
          {(control) => (
            <Input
              {...control}
              name="createdFrom"
              type="datetime-local"
              className="min-w-0"
              defaultValue={from}
            />
          )}
        </Field>
        <Field
          label="생성 종료 (KST)"
          className="col-span-2 min-w-0 xl:col-span-1"
        >
          {(control) => (
            <Input
              {...control}
              name="createdTo"
              type="datetime-local"
              className="min-w-0"
              defaultValue={to}
            />
          )}
        </Field>
        <Button type="submit" className="justify-self-start">
          검색
        </Button>
      </form>
      {page ? (
        <>
          {page.items.length === 0 ? (
            <p className="my-6 text-body text-fg-muted">
              조건에 맞는 예매가 없어요.
            </p>
          ) : (
            <RecordTable
              label="예매 목록"
              items={page.items}
              getKey={(booking) => booking.bookingId}
              rowHeading={{
                label: '예매 번호',
                cell: (booking) => (
                  <Link
                    className="inline-flex min-h-11 min-w-11 items-center rounded-control text-brand underline"
                    href={`/admin/bookings/${booking.bookingId}`}
                  >
                    #{booking.bookingId}
                  </Link>
                ),
              }}
              columns={[
                { label: '공연', cell: (booking) => booking.performanceTitle },
                { label: '회원 ID', cell: (booking) => booking.memberId },
                { label: '회차 ID', cell: (booking) => booking.scheduleId },
                {
                  label: '예매 상태',
                  cell: (booking) => {
                    const state = bookingStatuses[booking.status];
                    return <Badge tone={state.tone}>{state.label}</Badge>;
                  },
                },
                {
                  label: '금액',
                  cell: (booking) => formatWon(booking.totalAmount),
                },
                {
                  label: '생성일',
                  cell: (booking) => formatSeoul(booking.createdAt),
                },
              ]}
            />
          )}
          {page.nextCursor != null && (
            <Link
              href={`/admin/bookings?${next}`}
              className={buttonClassName({ variant: 'secondary' })}
            >
              다음 페이지
            </Link>
          )}
        </>
      ) : (
        <p role="alert" className="my-6 text-body text-danger">
          생성 기간을 확인해 주세요. 시작 시각은 종료 시각보다 늦을 수 없어요.
        </p>
      )}
    </Page>
  );
}
