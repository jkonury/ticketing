import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { Page, PageHeader } from '@/components/layout/page';
import { RouteLoading } from '@/components/route-loading';
import { Button, buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InlineError } from '@/components/ui/feedback';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import { readSettlementFilters } from '@/features/admin/admin-filters';
import { formatWon } from '@/lib/money';
import { ApiError } from '@/lib/problem';
import { listAdminSettlements } from '@/server/api/admin';
import { withSessionRedirect } from '@/server/auth/require-user';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type SettlementPage = Awaited<ReturnType<typeof listAdminSettlements>>;

const percent = new Intl.NumberFormat('ko-KR', {
  style: 'percent',
  maximumFractionDigits: 2,
});

export default function Route({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Settlements searchParams={searchParams} />
    </Suspense>
  );
}

async function Settlements({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const filters = readSettlementFilters(await searchParams);
  const { from, to, organizerId, performanceId } = filters;
  let page: SettlementPage | undefined;
  let errorMessage: string | undefined;
  try {
    page = await withSessionRedirect(() => listAdminSettlements(filters));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 400) throw error;
    errorMessage =
      error.code === 'INVALID_SETTLEMENT_CURSOR'
        ? '페이지 정보가 올바르지 않아요. 다시 조회해 주세요.'
        : '시작일과 종료일을 확인해 주세요. 날짜를 포함해 최대 31일까지 조회할 수 있어요.';
  }

  const next = new URLSearchParams({ from, to });
  if (organizerId !== undefined) next.set('organizerId', String(organizerId));
  if (performanceId !== undefined)
    next.set('performanceId', String(performanceId));
  if (page?.nextCursor) next.set('cursor', page.nextCursor);

  return (
    <Page>
      <PageHeader title="정산 관리" />
      <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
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
        <Field label="주최자 ID" className="min-w-0">
          {(control) => (
            <Input
              {...control}
              type="number"
              min={1}
              name="organizerId"
              defaultValue={organizerId}
            />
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
        {errorMessage && (
          <InlineError role="alert" className="col-span-full">
            {errorMessage}
          </InlineError>
        )}
      </form>
      {page && (
        <>
          <section className="mt-8" aria-labelledby="settlement-totals">
            <h2 id="settlement-totals" className="mb-3 text-title font-bold">
              조회 조건 전체 합계
            </h2>
            <SettlementTotals totals={page.totals} />
          </section>
          <section className="mt-8" aria-labelledby="settlement-rows">
            <h2 id="settlement-rows" className="text-title font-bold">
              일별 정산
            </h2>
            <RecordTable
              label="일별 정산 목록"
              items={page.items}
              getKey={(item) => `${item.settlementDate}:${item.performanceId}`}
              rowHeading={{
                label: '정산일',
                cell: (item) => (
                  <time dateTime={item.settlementDate}>
                    {item.settlementDate}
                  </time>
                ),
              }}
              columns={[
                {
                  label: '주최자 ID',
                  cell: (item) => (
                    <Link
                      href={`/admin/performances?organizerId=${item.organizerId}`}
                    >
                      {item.organizerId}
                    </Link>
                  ),
                },
                {
                  label: '공연 ID',
                  cell: (item) => (
                    <Link
                      href={`/admin/bookings?performanceId=${item.performanceId}`}
                    >
                      {item.performanceId}
                    </Link>
                  ),
                },
                {
                  label: '판매',
                  cell: (item) => (
                    <AmountAndCount
                      amount={item.saleAmount}
                      count={item.saleCount}
                    />
                  ),
                },
                {
                  label: '환불',
                  cell: (item) => (
                    <AmountAndCount
                      amount={item.refundAmount}
                      count={item.refundCount}
                    />
                  ),
                },
                { label: '순매출', cell: (item) => formatWon(item.netAmount) },
                {
                  label: '수수료',
                  cell: (item) => (
                    <>
                      <div>{formatWon(item.feeAmount)}</div>
                      <div className="text-caption text-fg-muted">
                        {percent.format(item.feeRate)}
                      </div>
                    </>
                  ),
                },
                {
                  label: '지급액',
                  cell: (item) => formatWon(item.payoutAmount),
                },
              ]}
            />
            {page.nextCursor && (
              <Link
                href={`/admin/settlements?${next}`}
                className={buttonClassName({ variant: 'secondary' })}
              >
                다음 페이지
              </Link>
            )}
          </section>
        </>
      )}
    </Page>
  );
}

function SettlementTotals({ totals }: { totals: SettlementPage['totals'] }) {
  const metrics = [
    { label: '판매', amount: totals.saleAmount, count: totals.saleCount },
    { label: '환불', amount: totals.refundAmount, count: totals.refundCount },
    { label: '순매출', amount: totals.netAmount },
    { label: '수수료', amount: totals.feeAmount },
    { label: '지급액', amount: totals.payoutAmount },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {metrics.map(({ label, amount, count }) => (
        <Card key={label}>
          <dt className="mb-1 text-caption text-fg-muted">{label}</dt>
          <dd className="font-semibold wrap-anywhere tabular-nums">
            <AmountAndCount amount={amount} count={count} />
          </dd>
        </Card>
      ))}
    </dl>
  );
}

function AmountAndCount({ amount, count }: { amount: number; count?: number }) {
  return (
    <>
      <div>{formatWon(amount)}</div>
      {count !== undefined && (
        <div className="text-caption font-normal text-fg-muted">
          {count.toLocaleString('ko-KR')}건
        </div>
      )}
    </>
  );
}
