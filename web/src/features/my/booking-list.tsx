import Link from 'next/link';
import type { MyPageView } from '@/server/aggregate/my-page';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Poster } from '@/components/ui/poster';
import { EmptyState, InlineError } from '@/components/ui/feedback';
import { bookingLabel, paymentLabel } from '@/lib/labels';
import { dDayLabel, formatSeoul, formatSeoulClock } from '@/lib/datetime';
import { myTabHref, myTabs } from '@/lib/my-tabs';
import { cx } from '@/lib/cx';
import { canResumePayment } from '@/lib/payment-resume';
import { CancelButton } from './cancel-button';
import { formatWon } from '@/lib/money';

const bookingTones: Record<string, BadgeTone> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  EXPIRED: 'neutral',
  CANCELLED: 'neutral',
};
const paymentTones: Record<string, BadgeTone> = {
  REQUESTED: 'warning',
  SUCCEEDED: 'success',
  FAILED: 'danger',
  REFUND_REQUESTED: 'warning',
  REFUNDED: 'neutral',
};

type MyBooking = MyPageView['bookings'][number];

export function BookingList({ view }: { view: MyPageView }) {
  // 예정 탭은 회차 시작이 가장 이른 예매를 D-day 카드로 올린다. 같으면 목록 순서를 따른다.
  const featured =
    view.tab === 'upcoming'
      ? view.bookings.reduce<MyBooking | null>(
          (earliest, booking) =>
            !earliest || booking.startsAt < earliest.startsAt
              ? booking
              : earliest,
          null,
        )
      : null;
  const rows = featured
    ? [featured, ...view.bookings.filter((booking) => booking !== featured)]
    : view.bookings;
  return (
    <>
      <nav aria-label="예매 구분" className="mb-5">
        <div className="flex gap-1 border-b border-line">
          {myTabs.map((tab) => {
            const current = tab.id === view.tab;
            return (
              <Link
                key={tab.id}
                href={myTabHref(tab.id)}
                aria-current={current ? 'page' : undefined}
                className={cx(
                  'inline-flex min-h-11 items-center border-b-2 px-4 text-body font-semibold focus-visible:outline-3 focus-visible:outline-brand',
                  current
                    ? 'border-brand text-brand-strong'
                    : 'border-transparent text-fg-muted hover:text-fg',
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {view.paymentsStatus === 'unavailable' && (
        <InlineError>결제 상태를 불러오지 못했어요</InlineError>
      )}
      {rows.length === 0 ? (
        <EmptyState title="예매 내역이 없어요." />
      ) : (
        <ul className="my-5 grid list-none gap-3 p-0">
          {rows.map((booking) =>
            view.tab === 'cancelled' ? (
              <CancelledRow key={booking.id} booking={booking} />
            ) : (
              <li key={booking.id}>
                <BookingCard
                  booking={booking}
                  view={view}
                  featured={booking === featured}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </>
  );
}

function CancelledRow({ booking }: { booking: MyBooking }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-control border border-line bg-canvas px-4 py-3 text-fg-muted">
      <span className="min-w-0 font-semibold wrap-anywhere">
        {booking.title}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-caption">
        <time dateTime={booking.startsAt}>{formatSeoul(booking.startsAt)}</time>
        <Badge>{bookingLabel(booking.status)}</Badge>
      </span>
    </li>
  );
}

function BookingCard({
  booking,
  view,
  featured,
}: {
  booking: MyBooking;
  view: MyPageView;
  featured: boolean;
}) {
  const canResume = canResumePayment(booking, view.serverTime);
  const dDay = featured
    ? dDayLabel(booking.startsAt, new Date(view.serverTime))
    : null;
  return (
    <Card
      className={cx(
        'grid gap-3 sm:items-center',
        featured
          ? 'grid-cols-[6rem_minmax(0,1fr)] border-brand-line bg-brand-soft/50 sm:grid-cols-[6rem_1fr_auto]'
          : 'sm:grid-cols-[4rem_1fr_auto]',
      )}
    >
      <div className={featured ? 'w-24 sm:w-full' : 'hidden sm:block'}>
        <Poster
          id={booking.performanceId}
          title={booking.title}
          className="rounded-control"
        />
      </div>
      <div className="grid min-w-0 gap-2">
        {dDay && (
          <p className="m-0 text-title font-extrabold text-brand-strong">
            {dDay}
          </p>
        )}
        <h3 className="m-0 text-heading font-bold wrap-anywhere text-fg">
          {booking.title}
        </h3>
        <p className="m-0 text-body text-fg-muted">
          {formatSeoul(booking.startsAt)} · 좌석 {booking.seatCount}석 ·{' '}
          {formatWon(booking.amount)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={bookingTones[booking.status] ?? 'neutral'}>
            {bookingLabel(booking.status)}
          </Badge>
          {view.paymentsStatus === 'ok' &&
            (booking.payment ? (
              <Badge tone={paymentTones[booking.payment.status] ?? 'neutral'}>
                {paymentLabel(booking.payment.status)}
              </Badge>
            ) : (
              <Badge>결제 내역 없음</Badge>
            ))}
        </div>
        {canResume && (
          <p className="text-body text-fg-muted">
            <time dateTime={booking.expiresAt}>
              {formatSeoulClock(booking.expiresAt)}까지 결제할 수 있어요
            </time>
          </p>
        )}
      </div>
      {canResume ? (
        <div className="col-span-2 flex flex-wrap items-start gap-2 sm:col-span-1">
          <Link
            href={`/bookings/${booking.id}/payment`}
            prefetch={false}
            className={buttonClassName()}
          >
            결제하기
          </Link>
          <CancelButton id={booking.id} awaitingPayment />
        </div>
      ) : booking.status === 'CONFIRMED' && view.tab === 'upcoming' ? (
        <div className="col-span-2 sm:col-span-1">
          <CancelButton id={booking.id} />
        </div>
      ) : null}
    </Card>
  );
}
