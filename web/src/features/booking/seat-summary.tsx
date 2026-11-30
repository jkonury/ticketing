import type { Ref } from 'react';
import { ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/feedback';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { formatSeoul } from '@/lib/datetime';
import {
  SEAT_LIMIT,
  SEAT_LIMIT_MESSAGE,
  seatName,
  type Schedule,
  type Seat,
} from './booking-shared';
import { won } from './seat-grid';

const holdMessage = '좌석을 확보한 뒤 선점 시간이 끝나기 전에 결제해 주세요.';

function SelectedSeatList({
  seats,
  canEdit,
  onRemove,
}: {
  seats: Seat[];
  canEdit: boolean;
  onRemove: (seat: Seat) => void;
}) {
  if (seats.length === 0)
    return <p className="text-caption text-fg-muted">선택한 좌석이 없어요.</p>;

  return (
    <ul className="divide-y divide-line text-caption">
      {seats.map((seat) => (
        <li
          key={seat.seatId}
          className="flex items-center justify-between gap-2 py-1"
        >
          <div className="min-w-0 wrap-anywhere">
            <p className="font-semibold text-fg">{seatName(seat)}</p>
            <p className="text-fg-muted tabular-nums">
              {seat.grade}석 · {won(seat.price)}
            </p>
          </div>
          <Button
            variant="ghost"
            className="min-w-11 shrink-0 px-2! text-caption"
            aria-label={`${seatName(seat)} 해제`}
            disabled={!canEdit}
            onClick={() => onRemove(seat)}
          >
            해제
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function SeatSummary({
  schedule,
  seats,
  ready,
  pending,
  notice,
  onRemove,
  onSubmit,
  summaryRef,
}: {
  schedule: Schedule;
  seats: Seat[];
  ready: boolean;
  pending: boolean;
  notice: string;
  onRemove: (seat: Seat) => void;
  onSubmit: () => void;
  summaryRef?: Ref<HTMLElement>;
}) {
  const count = seats.length;
  const countText = `${count} / ${SEAT_LIMIT}석`;
  const total = won(seats.reduce((sum, seat) => sum + seat.price, 0));
  const canEdit = ready && !pending;
  const action = pending
    ? '좌석을 확보하고 있어요'
    : count > 0
      ? `${count}석 예매하기`
      : '좌석을 선택해 주세요';
  return (
    <aside
      ref={summaryRef}
      aria-label="예매 요약"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-line bg-surface pt-2 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] shadow-bar lg:sticky lg:inset-x-auto lg:top-20 lg:bottom-auto lg:z-auto lg:grid-cols-1 lg:gap-4 lg:rounded-card lg:border lg:p-5 lg:shadow-none"
    >
      <div className="hidden wrap-anywhere lg:block">
        <h3 className="text-heading font-bold text-fg">
          {schedule.performanceTitle}
        </h3>
        <p className="mt-1 text-caption text-fg-muted">
          <time dateTime={schedule.startsAt}>
            {formatSeoul(schedule.startsAt)}
          </time>
          {schedule.performance?.venueName &&
            ` · ${schedule.performance.venueName}`}
        </p>
      </div>
      <div className="hidden border-t border-line pt-3 lg:block">
        <p className="text-heading font-bold text-fg tabular-nums">
          {countText}
        </p>
        <p className="text-caption text-fg-muted">{SEAT_LIMIT_MESSAGE}</p>
      </div>
      <div className="hidden lg:block">
        <SelectedSeatList seats={seats} canEdit={canEdit} onRemove={onRemove} />
      </div>
      {notice && (
        <InlineError role="alert" className="col-span-full wrap-anywhere">
          {notice}
        </InlineError>
      )}
      <div className="lg:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              aria-label={`선택한 좌석 보기 ${countText}`}
              className="bg-brand-soft/50 px-2 text-caption tabular-nums"
            >
              {countText}
              <ChevronUp aria-hidden="true" size={16} />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            title="선택한 좌석"
            className="pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          >
            <p className="text-caption text-fg-muted">
              {countText} · {SEAT_LIMIT_MESSAGE}
            </p>
            {notice && (
              <InlineError role="alert" className="wrap-anywhere">
                {notice}
              </InlineError>
            )}
            <SelectedSeatList
              seats={seats}
              canEdit={canEdit}
              onRemove={onRemove}
            />
            <p className="flex justify-between gap-3 border-t border-line pt-3 font-bold tabular-nums">
              <span>합계</span> {total}
            </p>
            <p className="text-caption text-fg-muted">{holdMessage}</p>
          </SheetContent>
        </Sheet>
      </div>
      <p
        aria-live="polite"
        className="flex flex-wrap items-baseline justify-end gap-x-2 text-fg lg:justify-between lg:border-t lg:border-line lg:pt-3"
      >
        <span className="sr-only">{count}석 선택, </span>
        <span className="text-caption font-semibold">합계</span>
        <span className="text-body font-bold tabular-nums wrap-anywhere lg:text-heading">
          {total}
        </span>
      </p>
      {count === SEAT_LIMIT && notice !== SEAT_LIMIT_MESSAGE && (
        <p className="col-span-full text-caption text-fg-muted lg:hidden">
          {SEAT_LIMIT_MESSAGE}
        </p>
      )}
      <Button
        fullWidth
        className="col-span-full"
        loading={pending}
        disabled={!ready || count === 0}
        onClick={onSubmit}
      >
        {action}
      </Button>
      <p className="hidden text-caption text-fg-muted lg:block">
        {holdMessage}
      </p>
    </aside>
  );
}
