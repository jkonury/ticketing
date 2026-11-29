import Link from 'next/link';
import type { ReactNode } from 'react';
import { Page, PageHeader } from '@/components/layout/page';
import { Button, buttonClassName } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { EmptyState, InlineError } from '@/components/ui/feedback';
import { RecordTable } from '@/components/ui/record-table';
import { SettlementTrend } from '@/features/organizer/settlement-trend';
import { ApiError } from '@/lib/problem';
import { formatSeoul, seoulDate } from '@/lib/datetime';
import { getOrganizerDashboard } from '@/server/aggregate/organizer-dashboard';
import { requireUser, withSessionRedirect } from '@/server/auth/require-user';

const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

function Metric({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cx(
        'grid content-start gap-2 rounded-card border border-line p-4',
        children ? 'bg-brand-soft/60 lg:row-span-2' : 'bg-surface',
      )}
    >
      <dt className="text-body font-semibold text-fg-muted">{label}</dt>
      <dd
        className={cx(
          'font-extrabold tracking-tight tabular-nums wrap-anywhere',
          children ? 'text-display' : 'text-title',
        )}
      >
        {value}
        {children}
      </dd>
    </div>
  );
}

export default async function Route({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; performance?: string }>;
}) {
  const user = await requireUser();
  if (user.role !== 'ORGANIZER')
    return (
      <Page>
        <PageHeader title="접근 권한이 없습니다 (403)" />
      </Page>
    );
  const query = await searchParams;
  const now = new Date();
  const to = query.to ?? seoulDate(now);
  const from = query.from ?? seoulDate(new Date(now.getTime() - 6 * 86400000));
  const view = await withSessionRedirect(() =>
    getOrganizerDashboard({ from, to }),
  ).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 403) return null;
    throw error;
  });
  if (!view)
    return (
      <Page>
        <PageHeader title="접근 권한이 없습니다 (403)" />
      </Page>
    );

  const performances = view.sales.status === 'ok' ? view.sales.data : [];
  const filter = performances.find(
    ({ performanceId }) => String(performanceId) === query.performance,
  );
  const schedules = filter
    ? view.schedules.filter(
        ({ performanceId }) => performanceId === filter.performanceId,
      )
    : view.schedules;
  const totalSeats = schedules.reduce((sum, item) => sum + item.totalSeats, 0);
  const soldSeats = schedules.reduce((sum, item) => sum + item.soldSeats, 0);
  const amount = schedules.reduce((sum, item) => sum + item.confirmedAmount, 0);
  const rate = totalSeats ? Math.round((soldSeats / totalSeats) * 100) : 0;

  return (
    <Page>
      <PageHeader
        title="주최자 대시보드"
        actions={
          <Link href="/organizer/new" className={buttonClassName()}>
            공연 등록
          </Link>
        }
      />
      <section aria-labelledby="sales-title">
        <h2 id="sales-title" className="mb-4 text-heading font-bold">
          판매 현황
        </h2>
        {view.sales.status === 'unavailable' ? (
          <InlineError>판매 현황을 불러오지 못했어요</InlineError>
        ) : schedules.length === 0 ? (
          <EmptyState title="등록된 회차가 없어요" />
        ) : (
          <>
            <form className="mb-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="from" value={from} />
              <input type="hidden" name="to" value={to} />
              <Field label="공연" className="w-full max-w-72">
                {(control) => (
                  <Select
                    {...control}
                    name="performance"
                    defaultValue={filter?.performanceId ?? ''}
                  >
                    <option value="">전체 공연</option>
                    {performances.map((show) => (
                      <option
                        key={show.performanceId}
                        value={show.performanceId}
                      >
                        {show.title}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Button type="submit" variant="secondary">
                적용
              </Button>
            </form>
            <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Metric label="판매율" value={`${rate}%`}>
                <div
                  aria-hidden="true"
                  className="mt-4 h-2 overflow-hidden rounded-pill bg-surface"
                >
                  <div
                    className="h-full rounded-pill bg-brand"
                    style={{ width: `${rate}%` }}
                  />
                </div>
              </Metric>
              <Metric label="확정 매출" value={won(amount)} />
              <Metric
                label="잔여석"
                value={`${(totalSeats - soldSeats).toLocaleString('ko-KR')}석`}
              />
            </dl>
            <RecordTable
              label="회차별 판매 현황"
              items={schedules}
              getKey={(item) => item.scheduleId}
              rowHeading={{
                label: '공연',
                cell: (item) => item.performanceTitle,
              }}
              columns={[
                { label: '회차', cell: (item) => formatSeoul(item.startsAt) },
                {
                  label: '판매 / 전체',
                  cell: (item) => `${item.soldSeats} / ${item.totalSeats}석`,
                },
                {
                  label: '확정 금액',
                  cell: (item) => won(item.confirmedAmount),
                },
              ]}
            />
          </>
        )}
      </section>
      <section aria-labelledby="settlement-title" className="mt-section-wide">
        <h2 id="settlement-title" className="mb-4 text-heading font-bold">
          정산
        </h2>
        <form className="flex flex-wrap items-end gap-3">
          {filter && (
            <input
              type="hidden"
              name="performance"
              value={filter.performanceId}
            />
          )}
          <Field label="시작" className="w-full max-w-60">
            {(c) => (
              <Input {...c} type="date" name="from" defaultValue={from} />
            )}
          </Field>
          <Field label="종료" className="w-full max-w-60">
            {(c) => <Input {...c} type="date" name="to" defaultValue={to} />}
          </Field>
          <Button type="submit">조회</Button>
        </form>
        {view.settlements.status === 'unavailable' ? (
          <InlineError className="mt-4">정산을 불러오지 못했어요</InlineError>
        ) : view.settlements.data.length ? (
          <>
            <SettlementTrend settlements={view.settlements.data} />
            <RecordTable
              label="공연별 정산"
              items={view.settlements.data}
              getKey={(item) => `${item.date}-${item.performanceId}`}
              rowHeading={{ label: '날짜', cell: (item) => item.date }}
              columns={[
                { label: '공연 ID', cell: (item) => item.performanceId },
                { label: '판매액', cell: (item) => won(item.saleAmount) },
                { label: '환불액', cell: (item) => won(item.refundAmount) },
                { label: '정산액', cell: (item) => won(item.payoutAmount) },
              ]}
            />
          </>
        ) : (
          <EmptyState className="mt-4" title="이 기간의 정산 내역이 없어요" />
        )}
      </section>
    </Page>
  );
}
