import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { buttonClassName } from '@/components/ui/button';
import { Poster } from '@/components/ui/poster';
import { formatSeoul } from '@/lib/datetime';
import { formatWon } from '@/lib/money';
import type { Booking, Schedule } from './booking-shared';

export function BookingDone({
  schedule,
  booking,
  payableAmount,
}: {
  schedule: Schedule;
  booking: Booking;
  payableAmount: number;
}) {
  return (
    <section
      className="mx-auto grid max-w-3xl gap-6"
      aria-labelledby="booking-done-title"
    >
      <div className="grid justify-items-center gap-2 text-center">
        <CircleCheck
          aria-hidden="true"
          className="size-12 text-success-strong motion-safe:animate-ticket-in"
        />
        <div className="grid justify-items-center gap-2 motion-safe:animate-ticket-in motion-safe:[animation-delay:80ms]">
          <h1
            id="booking-done-title"
            tabIndex={-1}
            ref={(heading) => heading?.focus()}
            className="text-title font-extrabold tracking-tight sm:text-display"
          >
            예매 완료
          </h1>
          <p className="text-fg-muted">
            예매가 끝났어요. 예매 내역은 내 예매에서 확인할 수 있어요.
          </p>
        </div>
      </div>
      <article
        aria-label="예매 티켓"
        className="grid overflow-hidden rounded-card border border-line bg-surface motion-safe:animate-ticket-in motion-safe:[animation-delay:120ms] md:grid-cols-[minmax(0,1fr)_15rem]"
      >
        <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 bg-ink p-5 text-white sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-6 sm:p-6">
          <Poster
            id={schedule.performance?.id ?? schedule.id}
            title={schedule.performanceTitle}
            imageUrl={schedule.performance?.posterUrl}
            className="rounded-control"
          />
          <div className="grid gap-2">
            <h2 className="text-heading font-extrabold break-keep wrap-anywhere sm:text-title">
              {schedule.performanceTitle}
            </h2>
            <time
              className="text-caption text-white/80 sm:text-body"
              dateTime={schedule.startsAt}
            >
              {formatSeoul(schedule.startsAt)}
            </time>
            {schedule.performance && (
              <p className="text-caption wrap-anywhere text-white/80 sm:text-body">
                {schedule.performance.venueName}
              </p>
            )}
            <p className="mt-1 text-body font-bold wrap-anywhere text-white">
              {booking.seats.map((seat) => seat.label).join(' · ')}
            </p>
          </div>
        </div>
        <dl className="ticket-stub grid content-center gap-4 p-5 sm:p-6">
          <div>
            <dt className="text-caption text-fg-muted">예매 번호</dt>
            <dd className="font-bold tabular-nums wrap-anywhere">
              {booking.bookingId}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-fg-muted">매수</dt>
            <dd className="font-bold tabular-nums">{booking.seats.length}매</dd>
          </div>
          <div>
            <dt className="text-caption text-fg-muted">결제 금액</dt>
            <dd className="text-heading font-bold text-brand tabular-nums wrap-anywhere">
              {formatWon(payableAmount)}
            </dd>
          </div>
        </dl>
      </article>
      <div className="flex flex-wrap justify-center gap-2 motion-safe:animate-ticket-in motion-safe:[animation-delay:200ms]">
        <Link href="/my" className={buttonClassName()}>
          내 예매 보기
        </Link>
        <Link href="/" className={buttonClassName({ variant: 'secondary' })}>
          다른 공연 보기
        </Link>
      </div>
    </section>
  );
}
