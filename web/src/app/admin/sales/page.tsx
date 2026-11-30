import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { Page, PageHeader } from '@/components/layout/page';
import { RouteLoading } from '@/components/route-loading';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InlineError } from '@/components/ui/feedback';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import { readSalesStatsFilters } from '@/features/admin/admin-filters';
import { formatWon } from '@/lib/money';
import { getAdminSales } from '@/server/aggregate/admin-sales';
import { withSessionRedirect } from '@/server/auth/require-user';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type SalesResult = Extract<
  Awaited<ReturnType<typeof getAdminSales>>,
  { status: 'ok' }
>;
type DailySales = Extract<
  SalesResult['daily'],
  { status: 'ok' }
>['data']['items'][number];

type SalesTotals = Omit<DailySales, 'date'>;

const salesColumns = [
  {
    label: '판매',
    cell: (item: SalesTotals) => (
      <AmountAndCount amount={item.saleAmount} count={item.saleCount} />
    ),
  },
  {
    label: '환불',
    cell: (item: SalesTotals) => (
      <AmountAndCount amount={item.refundAmount} count={item.refundCount} />
    ),
  },
  {
    label: '매수',
    cell: (item: SalesTotals) => item.seatCount.toLocaleString('ko-KR'),
  },
  {
    label: '매수 미상',
    cell: (item: SalesTotals) =>
      `${item.unknownSeatSaleCount.toLocaleString('ko-KR')}건`,
  },
  { label: '순판매액', cell: (item: SalesTotals) => formatWon(item.netAmount) },
];

export default function Route({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Sales searchParams={searchParams} />
    </Suspense>
  );
}

async function Sales({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const filters = readSalesStatsFilters(await searchParams);
  const { from, to, performanceId } = filters;
  const result = await withSessionRedirect(() => getAdminSales(filters));

  return (
    <Page>
      <PageHeader title="판매 통계" description="전일까지 집계해요." />
      <form
        key={JSON.stringify(filters)}
        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]"
      >
        <Field label="시작일 (KST)" required className="min-w-0">
          {(control) => (
            <Input {...control} type="date" name="from" defaultValue={from} />
          )}
        </Field>
        <Field label="종료일 (KST)" required className="min-w-0">
          {(control) => (
            <Input {...control} type="date" name="to" defaultValue={to} />
          )}
        </Field>
        <Field label="공연 ID" className="min-w-0">
          {(control) => (
            <Input
              {...control}
              type="number"
              min={1}
              name="performanceId"
              defaultValue={performanceId}
            />
          )}
        </Field>
        <Button type="submit" className="justify-self-start">
          조회
        </Button>
        {result.status === 'invalid-period' && (
          <InlineError role="alert" className="col-span-full">
            시작일과 종료일을 확인해 주세요. 날짜를 포함해 최대 92일까지 조회할
            수 있어요.
          </InlineError>
        )}
      </form>

      {result.status === 'ok' && (
        <>
          <section className="mt-8" aria-labelledby="sales-ranking">
            <h2 id="sales-ranking" className="mb-3 text-title font-bold">
              공연 순위
            </h2>
            {result.ranking.status === 'ok' ? (
              <RecordTable
                label="공연별 판매 순위"
                items={result.ranking.data}
                getKey={(item) => item.performanceId}
                rowHeading={{
                  label: '공연',
                  cell: (item) => item.title ?? `공연 ${item.performanceId}`,
                }}
                rowHref={(item) =>
                  `/admin/sales?${new URLSearchParams({ from, to, performanceId: String(item.performanceId) })}`
                }
                columns={[
                  {
                    label: '순판매액',
                    cell: (item) => formatWon(item.netAmount),
                  },
                ]}
              />
            ) : (
              <InlineError role="alert">
                공연 순위를 조회하지 못했어요.
              </InlineError>
            )}
          </section>

          <section className="mt-8" aria-labelledby="daily-sales">
            <h2 id="daily-sales" className="mb-3 text-title font-bold">
              일별 판매 추이
            </h2>
            {performanceId !== undefined && (
              <p className="mb-3 text-fg-muted">
                {result.performanceTitle ?? `공연 ${performanceId}`}
              </p>
            )}
            {result.daily.status === 'ok' ? (
              <>
                <SalesTrend items={result.daily.data.items} />
                <RecordTable
                  label="일별 판매 내역"
                  items={result.daily.data.items}
                  getKey={(item) => item.date}
                  rowHeading={{
                    label: '날짜',
                    cell: (item) => (
                      <time dateTime={item.date}>{item.date}</time>
                    ),
                  }}
                  columns={salesColumns}
                />
              </>
            ) : (
              <InlineError role="alert">
                일별 판매 통계를 조회하지 못했어요.
              </InlineError>
            )}
          </section>

          {performanceId !== undefined && result.daily.status === 'ok' && (
            <section className="mt-8" aria-labelledby="schedule-sales">
              <h2 id="schedule-sales" className="text-title font-bold">
                회차별 내역
              </h2>
              <RecordTable
                label="회차별 판매 내역"
                items={result.daily.data.schedules}
                getKey={(item) => item.scheduleId}
                rowHeading={{
                  label: '회차 ID',
                  cell: (item) => (
                    <Link href={`/admin/performances/${performanceId}`}>
                      {item.scheduleId}
                    </Link>
                  ),
                }}
                columns={salesColumns}
              />
            </section>
          )}
        </>
      )}
    </Page>
  );
}

function AmountAndCount({ amount, count }: { amount: number; count: number }) {
  return (
    <>
      <div>{formatWon(amount)}</div>
      <div className="text-caption text-fg-muted">
        {count.toLocaleString('ko-KR')}건
      </div>
    </>
  );
}

function SalesTrend({ items }: { items: readonly DailySales[] }) {
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return null;
  const max = items.reduce(
    (largest, item) => Math.max(largest, Math.abs(item.netAmount)),
    1,
  );

  return (
    <Card>
      <h3 className="mb-3 text-heading font-bold">순판매액</h3>
      <div aria-hidden="true">
        <div className="relative flex h-28 items-stretch gap-px rounded-control bg-canvas sm:gap-1">
          <span className="absolute inset-x-0 top-1/2 border-t border-line-strong" />
          {items.map(({ date, netAmount }) => (
            <div
              key={date}
              title={`${date} ${formatWon(netAmount)}`}
              className="relative grid min-w-0 flex-1 grid-rows-2"
            >
              <div className="flex flex-col justify-end">
                {netAmount > 0 && (
                  <span
                    className="rounded-t-control bg-brand"
                    style={{ height: `${(netAmount / max) * 100}%` }}
                  />
                )}
              </div>
              <div>
                {netAmount < 0 && (
                  <div
                    className="rounded-b-control bg-danger"
                    style={{ height: `${(-netAmount / max) * 100}%` }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-caption text-fg-muted">
          <time dateTime={first.date}>{first.date}</time>
          {last !== first && <time dateTime={last.date}>{last.date}</time>}
        </div>
      </div>
    </Card>
  );
}
