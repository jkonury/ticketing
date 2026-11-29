import Link from 'next/link';
import { Page as PageShell } from '@/components/layout/page';
import { buttonClassName } from '@/components/ui/button';
import { MyCoupons } from '@/features/my/my-coupons';
import { BookingList } from '@/features/my/booking-list';
import { getMyPage } from '@/server/aggregate/my-page';
import { requireUser, withSessionRedirect } from '@/server/auth/require-user';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  await requireUser();
  const parsed = Number((await searchParams).cursor);
  const cursor =
    Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  const view = await withSessionRedirect(() => getMyPage(cursor));
  return (
    <PageShell>
      <BookingList view={view} />
      {(cursor !== undefined || view.nextCursor != null) && (
        <nav
          aria-label="예매 내역 페이지"
          className="mt-4 mb-section flex flex-wrap gap-2"
        >
          {cursor !== undefined && (
            <Link
              href="/my"
              className={buttonClassName({ variant: 'secondary' })}
            >
              최근 예매
            </Link>
          )}
          {view.nextCursor != null && (
            <Link
              href={`/my?cursor=${view.nextCursor}`}
              className={buttonClassName({ variant: 'secondary' })}
            >
              이전 예매
            </Link>
          )}
        </nav>
      )}
      <MyCoupons view={view} />
    </PageShell>
  );
}
