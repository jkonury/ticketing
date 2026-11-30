import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { buttonClassName } from '@/components/ui/button';
import { Poster } from '@/components/ui/poster';
import { formatSeoul } from '@/lib/datetime';
import type { Booking, Schedule } from './booking-shared';
import { BookingProgress } from './booking-progress';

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
      className="mx-auto grid max-w-2xl gap-6"
      aria-labelledby="booking-done-title"
    >
      <h1
        id="booking-done-title"
        tabIndex={-1}
        ref={(heading) => heading?.focus()}
        className="flex items-center gap-3 text-title font-extrabold tracking-tight sm:text-display"
      >
        <CircleCheck
          aria-hidden="true"
          className="size-8 shrink-0 text-success-strong"
        />
        예매 완료
      </h1>
      <BookingProgress current="done" />
      <div className="overflow-hidden rounded-card border border-brand-line bg-surface">
        <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 bg-brand-soft/50 p-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-6 sm:p-6">
          <Poster
            id={schedule.performance?.id ?? schedule.id}
            title={schedule.performanceTitle}
            imageUrl={schedule.performance?.posterUrl}
            hideFallbackTitle
            className="rounded-control"
          />
          <div className="grid gap-2">
            <h2 className="text-heading font-extrabold break-keep wrap-anywhere sm:text-title">
              {schedule.performanceTitle}
            </h2>
            <time
              className="text-caption text-fg-muted sm:text-body"
              dateTime={schedule.startsAt}
            >
              {formatSeoul(schedule.startsAt)}
            </time>
            {schedule.performance && (
              <p className="text-caption wrap-anywhere text-fg-muted sm:text-body">
                {schedule.performance.venueName}
              </p>
            )}
          </div>
        </div>
        <dl className="ticket-perforation grid grid-cols-2 gap-x-3 gap-y-4 p-4 sm:p-6">
          <div className="col-span-2">
            <dt className="text-caption font-semibold text-fg-muted">좌석</dt>
            <dd className="mt-1 text-heading font-extrabold text-brand-strong wrap-anywhere">
              {booking.seats.map((seat) => seat.label).join(' · ')}
            </dd>
          </div>
          <div className="border-t border-line pt-4">
            <dt className="text-caption text-fg-muted">예매 번호</dt>
            <dd className="font-bold tabular-nums wrap-anywhere">
              {booking.bookingId}
            </dd>
          </div>
          <div className="border-t border-line pt-4">
            <dt className="text-caption text-fg-muted">예매 금액</dt>
            <dd className="font-bold tabular-nums wrap-anywhere">
              {payableAmount.toLocaleString('ko-KR')}원
            </dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/my" className={buttonClassName()}>
          마이페이지
        </Link>
        <Link href="/" className={buttonClassName({ variant: 'secondary' })}>
          공연 목록
        </Link>
      </div>
    </section>
  );
}
