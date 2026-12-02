import Link from 'next/link';
import { Page as PageShell, PageHeader } from '@/components/layout/page';
import { buttonClassName } from '@/components/ui/button';
import { MyCoupons } from '@/features/my/my-coupons';
import { BookingList } from '@/features/my/booking-list';
import { getMyPage } from '@/server/aggregate/my-page';
import { myTabHref, parseMyTab } from '@/lib/my-tabs';
import { requireUser, withSessionRedirect } from '@/server/auth/require-user';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; tab?: string }>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = parseMyTab(params.tab);
  const parsed = Number(params.cursor);
  const cursor =
    Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  const view = await withSessionRedirect(() => getMyPage(cursor, tab));
  return (
    <PageShell>
      <PageHeader title="마이페이지" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0">
          <BookingList view={view} />
          {(cursor !== undefined || view.nextCursor != null) && (
            <nav
              aria-label="예매 내역 페이지"
              className="mt-4 mb-section flex flex-wrap gap-2"
            >
              {cursor !== undefined && (
                <Link
                  href={myTabHref(tab)}
                  className={buttonClassName({ variant: 'secondary' })}
                >
                  최근 예매
                </Link>
              )}
              {view.nextCursor != null && (
                <Link
                  href={myTabHref(tab, view.nextCursor)}
                  className={buttonClassName({ variant: 'secondary' })}
                >
                  이전 예매
                </Link>
              )}
            </nav>
          )}
        </div>
        <aside aria-label="쿠폰 지갑" className="lg:sticky lg:top-24">
          <MyCoupons view={view} />
        </aside>
      </div>
    </PageShell>
  );
}
