import { Suspense } from 'react';
import Link from 'next/link';
import { RouteLoading } from '@/components/route-loading';
import { Page, PageHeader } from '@/components/layout/page';
import { buttonClassName } from '@/components/ui/button';
import { RecordTable } from '@/components/ui/record-table';
import { formatSeoul } from '@/lib/datetime';
import { listAdminCoupons } from '@/server/api/admin-coupons';
import { withSessionRedirect } from '@/server/auth/require-user';
import { formatWon } from '@/lib/money';

type SearchParams = Promise<{ cursor?: string }>;

export default function Route({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Coupons searchParams={searchParams} />
    </Suspense>
  );
}

async function Coupons({ searchParams }: { searchParams: SearchParams }) {
  const { cursor } = await searchParams;
  const parsed = cursor ? Number(cursor) : NaN;
  const page = await withSessionRedirect(() =>
    listAdminCoupons({ cursor: Number.isFinite(parsed) ? parsed : undefined }),
  );
  return (
    <Page>
      <PageHeader
        title="쿠폰"
        actions={
          <Link href="/admin/coupons/new" className={buttonClassName()}>
            쿠폰 생성
          </Link>
        }
      />
      <RecordTable
        label="쿠폰 목록"
        items={page.items}
        getKey={(coupon) => coupon.id}
        rowHeading={{
          label: '이름',
          cell: (coupon) => (
            <Link
              className="inline-flex min-h-11 min-w-11 items-center rounded-control"
              href={`/admin/coupons/${coupon.id}`}
            >
              {coupon.name}
            </Link>
          ),
        }}
        columns={[
          { label: 'ID', cell: (coupon) => coupon.id },
          {
            label: '할인',
            cell: (coupon) =>
              coupon.discountType === 'RATE'
                ? `${coupon.discountValue}%`
                : formatWon(coupon.discountValue),
          },
          { label: '발급 방식', cell: (coupon) => coupon.issueMode },
          {
            label: '기간',
            cell: (coupon) =>
              `${formatSeoul(coupon.validFrom)} ~ ${formatSeoul(coupon.validUntil)}`,
          },
          { label: '상태', cell: (coupon) => coupon.status },
          {
            label: '발급(미사용) / 예약 / 사용 / 회수',
            cell: ({ stats }) =>
              `${stats.issued} / ${stats.reserved} / ${stats.used} / ${stats.revoked}`,
          },
        ]}
      />
      {page.nextCursor !== null && (
        <Link
          href={`/admin/coupons?cursor=${page.nextCursor}`}
          className={buttonClassName({ variant: 'secondary' })}
        >
          다음 페이지
        </Link>
      )}
    </Page>
  );
}
