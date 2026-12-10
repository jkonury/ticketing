'use client';

import { memo, useCallback, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import type { SeatGradeColor } from '@/lib/seat-grade';
import { seatName, type Seat, type SeatStatus } from './booking-shared';
import { useDragScroll } from './use-drag-scroll';
import {
  useSeatLayout,
  type SeatRow,
  type SeatSectionLayout,
} from './use-seat-layout';
import {
  moveTabFocus,
  useSeatNavigation,
  type SeatNavigationHandlers,
} from './use-seat-navigation';
import { formatWon } from '@/lib/money';

const STATUS_TEXT: Record<SeatStatus, string> = {
  AVAILABLE: '선택 가능',
  HELD: '선점됨',
  SOLD: '판매됨',
};

export function statusText(status: SeatStatus | undefined) {
  return status ? STATUS_TEXT[status] : '확인 중';
}

export function seatLabel(
  seat: Seat,
  status: SeatStatus | undefined,
  selected = false,
) {
  const label = selected ? '내 선택' : statusText(status);
  return `${seatName(seat)}, ${seat.grade}석 ${formatWon(seat.price)}, ${label}`;
}

function seatTip(seat: Seat) {
  return `${seatName(seat)} · ${seat.grade} ${formatWon(seat.price)}`;
}

function Mark({ kind }: { kind: 'check' | 'x' }) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden="true"
      className="size-3.5 max-h-full max-w-full fill-none stroke-current stroke-2"
    >
      {kind === 'check' ? (
        <path d="M2.5 6.5 5 9l4.5-5.5" />
      ) : (
        <path d="M3 3l6 6M9 3 3 9" />
      )}
    </svg>
  );
}

const chipBase =
  'relative m-0 flex items-center justify-center rounded-control border p-0 text-caption cursor-pointer transition-colors duration-150 motion-reduce:transition-none';

function chipClass(
  status: SeatStatus | undefined,
  selected: boolean,
  flashing: boolean,
  gradeColor?: string,
) {
  if (selected)
    return 'border-2 border-brand-strong bg-brand text-on-brand ring-2 ring-on-brand/50 ring-inset';
  if (status === 'AVAILABLE')
    return cx('text-fg hover:border-brand', gradeColor ?? 'border-line-strong');
  if (status === 'HELD')
    return cx(
      'cursor-not-allowed border-seat-held-stripe bg-seat-held text-fg',
      'bg-[repeating-linear-gradient(135deg,var(--color-seat-held-stripe)_0_2px,transparent_2px_6px)]',
      flashing && 'ring-2 ring-warning ring-offset-1 motion-safe:animate-pulse',
    );
  if (status === 'SOLD')
    return 'cursor-not-allowed border-seat-sold bg-seat-sold text-on-seat-sold';
  return 'cursor-not-allowed border-line bg-disabled text-on-disabled';
}

type SeatState = {
  statuses: Record<number, SeatStatus>;
  selected: number[];
  flashing: ReadonlySet<number>;
  /** 스냅샷을 받은 뒤에만 선택할 수 있다. */
  interactive: boolean;
  onToggle: (seat: Seat) => void;
};
type SeatNavigation = SeatNavigationHandlers & {
  firstId: number | undefined;
};
type SeatColors = ReadonlyMap<string, string>;

export function SeatGrid({
  seats,
  grades,
  colors,
  ...state
}: {
  seats: Seat[];
  /** 범례용 등급·가격·색. 요약과 같은 값을 쓰도록 호출처가 한 번만 계산해 넘긴다. */
  grades: SeatGradeColor[];
  colors: SeatColors;
} & SeatState) {
  const { sections, lines, positions } = useSeatLayout(seats);
  const availableCounts = useMemo(
    () =>
      sections.map(({ rows }) => {
        let known = false;
        let count = 0;
        for (const row of rows) {
          for (const seat of row.seats) {
            const status = state.statuses[seat.seatId];
            if (status) known = true;
            if (status === 'AVAILABLE') count++;
          }
        }
        return known ? count : null;
      }),
    [sections, state.statuses],
  );
  const [section, setSection] = useState<string>();
  const tabId = useId();
  const active =
    sections.find((layout) => layout.section === section) ?? sections[0];
  const firstId = active?.rows[0]?.seats[0]?.seatId;
  const { registerSeat, focusSeat, moveSeat } = useSeatNavigation({
    lines,
    positions,
    firstId,
    onSectionChange: setSection,
  });

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div
        aria-hidden="true"
        className="mx-auto mt-1 w-3/5 max-w-md rounded-t-[50%_100%] border-t-2 border-line-strong bg-linear-to-b from-brand-soft to-surface py-2 text-center text-caption font-bold tracking-[0.3em] text-fg-muted"
      >
        무대
      </div>
      {sections.length > 0 && (
        <div
          role="tablist"
          aria-label="좌석 구역"
          className="flex flex-wrap justify-center gap-2"
        >
          {sections.map((layout, index) => {
            const selected = active === layout;
            const count = availableCounts[index];
            const labelId = `${tabId}-label-${index}`;
            return (
              <Button
                key={layout.section}
                id={`${tabId}-tab-${index}`}
                role="tab"
                variant={selected ? 'primary' : 'secondary'}
                aria-selected={selected}
                aria-controls={`${tabId}-panel-${index}`}
                tabIndex={selected ? 0 : -1}
                className="min-w-24 px-3! py-1! text-caption wrap-anywhere"
                onFocus={() => setSection(layout.section)}
                onClick={() => setSection(layout.section)}
                onKeyDown={(event) =>
                  moveTabFocus(event, index, sections.length)
                }
              >
                <span className="grid min-w-0 justify-items-center">
                  <span id={labelId}>{layout.section}구역</span>{' '}
                  <span className="font-normal tabular-nums">
                    {count === null
                      ? '좌석 수 확인 중'
                      : `선택 가능 ${count}석`}
                  </span>
                </span>
              </Button>
            );
          })}
        </div>
      )}
      {grades.length > 0 && (
        <ul
          aria-label="좌석 등급과 가격"
          className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-muted"
        >
          {grades.map(({ grade, price, color }) => (
            <Legend
              key={grade}
              name={`${grade} ${formatWon(price)}`}
              status="AVAILABLE"
              color={color}
            />
          ))}
        </ul>
      )}
      {sections.map((layout, index) => (
        <div
          key={layout.section}
          id={`${tabId}-panel-${index}`}
          role="tabpanel"
          aria-labelledby={`${tabId}-label-${index}`}
          hidden={active !== layout}
        >
          {active === layout && (
            <SeatSection
              layout={layout}
              colors={colors}
              firstId={firstId}
              registerSeat={registerSeat}
              focusSeat={focusSeat}
              moveSeat={moveSeat}
              {...state}
            />
          )}
        </div>
      ))}
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-caption text-fg-muted">
        <Legend name="내 선택" status="AVAILABLE" selected />
        <Legend name="다른 사용자 선점" status="HELD" />
        <Legend name="판매됨" status="SOLD" />
      </ul>
    </div>
  );
}

function SeatSection({
  layout,
  ...props
}: { layout: SeatSectionLayout; colors: SeatColors } & SeatState &
  SeatNavigation) {
  const { section, rows } = layout;
  const [tip, setTip] = useState<Seat | null>(null);
  const [scroll, setScroll] = useState<'none' | 'more' | 'end'>('none');
  const dragScroll = useDragScroll();
  const measureScroll = useCallback((element: HTMLDivElement) => {
    const maxScroll = element.scrollWidth - element.clientWidth;
    if (maxScroll <= 1) setScroll('none');
    else setScroll(element.scrollLeft < maxScroll - 1 ? 'more' : 'end');
  }, []);
  const observeScroll = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => measureScroll(element));
      observer.observe(element);
      if (element.firstElementChild)
        observer.observe(element.firstElementChild);
      return () => observer.disconnect();
    },
    [measureScroll],
  );

  return (
    <div
      role="group"
      aria-label={`${section}구역`}
      className="min-w-0 rounded-control border border-line px-3 pb-3 motion-safe:animate-fade-in"
    >
      <div className="sticky top-(--header-height) z-20 -mx-3 rounded-t-control border-b border-line bg-surface px-3 py-2">
        <p className="text-body font-semibold text-fg">{section}구역</p>
        {scroll !== 'none' && (
          <p className="text-caption text-fg-muted">
            <span className="pointer-fine:hidden">좌우로 밀어 보세요.</span>
            <span className="hidden pointer-fine:inline">
              좌석 배치를 끌어 좌우로 옮겨 보세요.
            </span>
          </p>
        )}
        <p role="status" className="min-h-5 text-caption font-semibold text-fg">
          {tip && seatTip(tip)}
        </p>
      </div>
      <div className="relative -mx-1.5 mt-1">
        <div
          ref={observeScroll}
          data-seat-viewport
          data-more-seats={scroll === 'more'}
          className={cx(
            'overflow-x-auto scroll-pr-6 scroll-pl-12 p-1.5',
            scroll !== 'none' &&
              'pointer-fine:cursor-grab pointer-fine:data-dragging:cursor-grabbing pointer-fine:data-dragging:select-none',
          )}
          onScroll={(event) => measureScroll(event.currentTarget)}
          {...dragScroll}
        >
          <SeatRows rows={rows} onTip={setTip} {...props} />
        </div>
        {scroll === 'more' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-linear-to-l from-surface to-transparent"
          />
        )}
      </div>
    </div>
  );
}

const SeatRows = memo(function SeatRows({
  rows,
  colors,
  onTip,
  statuses,
  selected,
  flashing,
  interactive,
  onToggle,
  firstId,
  registerSeat,
  focusSeat,
  moveSeat,
}: {
  rows: SeatRow[];
  colors: SeatColors;
  onTip: (seat: Seat) => void;
} & SeatState &
  SeatNavigation) {
  const columnCount = Math.max(...rows.map((row) => row.seats.length));
  return (
    <div className="mx-auto grid w-max grid-cols-[max-content_max-content_max-content] items-center [--seat-size:2.75rem] lg:[--seat-size:1.75rem]">
      {rows.map(({ row, seats }) => (
        <div
          key={row}
          className="col-span-3 grid grid-cols-subgrid items-center"
        >
          <span
            aria-hidden="true"
            className="sticky left-0 z-10 flex min-w-6 items-center self-stretch bg-surface pr-1 pb-1 text-caption font-semibold whitespace-nowrap text-fg-muted before:absolute before:inset-y-0 before:-left-1.5 before:w-1.5 before:bg-surface"
          >
            {row}열
          </span>
          <div
            className="grid gap-1 pb-1"
            style={{
              gridTemplateColumns: `repeat(${columnCount}, var(--seat-size))`,
            }}
          >
            {seats.map((seat) => (
              <SeatChip
                key={seat.seatId}
                seat={seat}
                status={statuses[seat.seatId]}
                selected={selected.includes(seat.seatId)}
                flashing={flashing.has(seat.seatId)}
                interactive={interactive}
                gradeColor={colors.get(seat.grade)}
                entryPoint={seat.seatId === firstId}
                registerSeat={registerSeat}
                focusSeat={focusSeat}
                moveSeat={moveSeat}
                onTip={onTip}
                onToggle={onToggle}
              />
            ))}
          </div>
          <span
            aria-hidden="true"
            className="hidden min-w-6 lg:flex items-center self-stretch pb-1 pl-1 text-caption font-semibold whitespace-nowrap text-fg-muted"
          >
            {row}열
          </span>
        </div>
      ))}
    </div>
  );
});

const SeatChip = memo(function SeatChip({
  seat,
  status,
  selected,
  flashing,
  interactive,
  gradeColor,
  entryPoint,
  registerSeat,
  focusSeat,
  moveSeat,
  onTip,
  onToggle,
}: {
  seat: Seat;
  status: SeatStatus | undefined;
  selected: boolean;
  flashing: boolean;
  interactive: boolean;
  gradeColor: string | undefined;
  entryPoint: boolean;
  onTip: (seat: Seat) => void;
  onToggle: (seat: Seat) => void;
} & SeatNavigationHandlers) {
  const enabled = interactive && (selected || status === 'AVAILABLE');
  return (
    <button
      ref={(element) => registerSeat(seat.seatId, element)}
      type="button"
      aria-label={seatLabel(seat, status, selected)}
      aria-pressed={selected}
      aria-disabled={!enabled}
      tabIndex={entryPoint ? 0 : -1}
      className={cx(
        chipBase,
        'aspect-square min-w-0 scroll-mt-44 scroll-mb-[calc(var(--seat-summary-height,8rem)+1rem)] focus-visible:z-1 lg:scroll-mb-4',
        chipClass(status, selected, flashing, gradeColor),
        selected && 'motion-safe:animate-seat-pick',
      )}
      onFocus={(event) => {
        focusSeat(event.currentTarget);
        onTip(seat);
      }}
      onMouseEnter={() => onTip(seat)}
      onKeyDown={(event) => moveSeat(event, seat.seatId)}
      onClick={() => {
        onTip(seat);
        if (enabled) onToggle(seat);
      }}
    >
      {selected ? (
        <Mark kind="check" />
      ) : status === 'SOLD' ? (
        <Mark kind="x" />
      ) : null}
    </button>
  );
});

function Legend({
  name,
  status,
  selected = false,
  color,
}: {
  name: string;
  status: SeatStatus;
  selected?: boolean;
  color?: string;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cx(
          chipBase,
          'size-5 cursor-default',
          chipClass(status, selected, false, color),
        )}
      >
        {selected ? (
          <Mark kind="check" />
        ) : status === 'SOLD' ? (
          <Mark kind="x" />
        ) : null}
      </span>
      {name}
    </li>
  );
}
