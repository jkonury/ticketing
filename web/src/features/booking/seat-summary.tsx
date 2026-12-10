import type { Ref } from 'react';
import { ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/feedback';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { MAX_SEATS_PER_BOOKING } from '@/lib/booking-contract';
import { cx } from '@/lib/cx';
import { formatSeoul } from '@/lib/datetime';
import {
  SEAT_LIMIT_MESSAGE,
  seatName,
  type Schedule,
  type Seat,
} from './booking-shared';
import { formatWon } from '@/lib/money';

const holdMessage = '좌석을 확보한 뒤 선점 시간이 끝나기 전에 결제해 주세요.';

const dotClass = 'size-3 shrink-0 rounded-[4px] border-[1.5px]';

function SelectedSeatList({
  seats,
  colors,
  canEdit,
  onRemove,
}: {
  seats: Seat[];
  colors: ReadonlyMap<string, string>;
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
          <i
            aria-hidden="true"
            className={cx(dotClass, colors.get(seat.grade))}
          />
          <div className="min-w-0 flex-1 wrap-anywhere">
            <p className="font-semibold text-fg">{seatName(seat)}</p>
            <p className="text-fg-muted tabular-nums">
              {seat.grade}석 · {formatWon(seat.price)}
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

/** 더 고를 수 있는 좌석 수만큼 빈 슬롯을 보여 준다. 장식이라 보조기술에는 알리지 않는다. */
function EmptySlots({ taken }: { taken: number }) {
  const rest = Math.max(MAX_SEATS_PER_BOOKING - taken, 0);
  if (rest === 0 || taken === 0) return null;
  return (
    <div aria-hidden="true" className="mt-1 grid gap-1">
      {Array.from({ length: rest }, (_, index) => (
        <div
          key={index}
          className="rounded-control border border-dashed border-line-strong px-3 py-2 text-caption text-fg-muted"
        >
          {taken + index + 1}번째 좌석
        </div>
      ))}
    </div>
  );
}

export function SeatSummary({
  schedule,
  seats,
  colors,
  ready,
  pending,
  notice,
  onRemove,
  onSubmit,
  summaryRef,
}: {
  schedule: Schedule;
  seats: Seat[];
  colors: ReadonlyMap<string, string>;
  ready: boolean;
  pending: boolean;
  notice: string;
  onRemove: (seat: Seat) => void;
  onSubmit: () => void;
  summaryRef?: Ref<HTMLElement>;
}) {
  const count = seats.length;
  const countText = `${count} / ${MAX_SEATS_PER_BOOKING}석`;
  const total = formatWon(seats.reduce((sum, seat) => sum + seat.price, 0));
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
          <span
            key={countText}
            className="inline-block motion-safe:animate-value-swap"
          >
            {countText}
          </span>
        </p>
        <p className="text-caption text-fg-muted">{SEAT_LIMIT_MESSAGE}</p>
      </div>
      <div className="hidden lg:block">
        <SelectedSeatList
          seats={seats}
          colors={colors}
          canEdit={canEdit}
          onRemove={onRemove}
        />
        <EmptySlots taken={count} />
      </div>
      {notice && (
        <InlineError role="alert" className="col-span-full wrap-anywhere">
          {notice}
        </InlineError>
      )}
      {count > 0 && (
        <ul
          aria-hidden="true"
          className="col-span-full m-0 flex list-none gap-1.5 overflow-x-auto p-0 lg:hidden"
        >
          {seats.map((seat) => (
            <li
              key={seat.seatId}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill bg-canvas px-2.5 text-caption font-semibold whitespace-nowrap"
            >
              <i className={cx(dotClass, colors.get(seat.grade))} />
              {seat.section} {seat.row}열 {seat.number}번
            </li>
          ))}
        </ul>
      )}
      <div className="lg:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              aria-label={`선택한 좌석 보기 ${countText}`}
              className="bg-brand-soft/50 px-2 text-caption tabular-nums"
            >
              <span
                key={countText}
                className="inline-block motion-safe:animate-value-swap"
              >
                {countText}
              </span>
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
              colors={colors}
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
        <span className="sr-only">
          {count}석 선택, 합계 {total}
        </span>
        <span aria-hidden="true" className="text-caption font-semibold">
          합계
        </span>
        {/* 값이 바뀌면 다시 마운트해 전환을 재생한다. 알림은 위의 sr-only 문구가 맡는다. */}
        <span
          key={total}
          aria-hidden="true"
          className="text-body font-bold tabular-nums wrap-anywhere motion-safe:animate-value-swap lg:text-heading"
        >
          {total}
        </span>
      </p>
      {count === MAX_SEATS_PER_BOOKING && notice !== SEAT_LIMIT_MESSAGE && (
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
