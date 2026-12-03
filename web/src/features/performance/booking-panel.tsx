'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { cx } from '@/lib/cx';
import { formatSeoulDay, formatSeoulParts, seoulDayKey } from '@/lib/datetime';
import { formatWon } from '@/lib/money';

export type PanelSchedule = {
  id: number;
  startsAt: string;
  /** null이면 잔여 좌석을 확인하지 못한 회차 */
  seats: { available: number; total: number } | null;
};

const soldOut = (schedule: PanelSchedule) => schedule.seats?.available === 0;

/** 날짜 → 회차 → 예매 버튼 하나로 이어지는 예매 패널. */
export function BookingPanel({
  schedules,
  grades,
}: {
  schedules: PanelSchedule[];
  grades: { grade: string; price: number; color: string }[];
}) {
  const [selectedId, setSelectedId] = useState(
    () => (schedules.find((item) => !soldOut(item)) ?? schedules[0])?.id,
  );
  const selected = schedules.find((item) => item.id === selectedId);

  if (!selected) {
    return (
      <div className="p-4">
        <EmptyState title="예매할 수 있는 회차가 없어요" />
      </div>
    );
  }

  const days = [
    ...new Set(schedules.map((item) => seoulDayKey(item.startsAt))),
  ];
  const selectedDay = seoulDayKey(selected.startsAt);
  const slots = schedules.filter(
    (item) => seoulDayKey(item.startsAt) === selectedDay,
  );
  const { time } = formatSeoulParts(selected.startsAt);
  const day = formatSeoulDay(selected.startsAt);

  return (
    <>
      <div
        role="group"
        aria-label="날짜 선택"
        className="flex flex-wrap gap-2 px-5 pt-4 sm:px-6"
      >
        {days.map((key) => {
          const daySchedules = schedules.filter(
            (item) => seoulDayKey(item.startsAt) === key,
          );
          const first = daySchedules[0];
          const allSoldOut = daySchedules.every(soldOut);
          const on = key === selectedDay;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setSelectedId(
                  (daySchedules.find((item) => !soldOut(item)) ?? first).id,
                )
              }
              className={cx(
                'min-h-14 min-w-16 cursor-pointer rounded-card border px-3 py-1.5 text-center text-caption font-semibold tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand',
                on
                  ? 'border-brand bg-brand text-on-brand'
                  : 'border-line bg-surface text-fg-muted hover:border-brand-line',
                allSoldOut && !on && 'opacity-60',
              )}
            >
              <span className="block">{formatSeoulDay(first.startsAt)}</span>
              {allSoldOut && <span className="block">매진</span>}
            </button>
          );
        })}
      </div>

      <ul
        key={selectedDay}
        aria-label="회차 선택"
        className="m-0 grid list-none gap-2 px-5 pt-3 pb-1 motion-safe:animate-fade-in sm:px-6"
      >
        {slots.map((slot) => {
          const on = slot.id === selected.id;
          const out = soldOut(slot);
          const percent = slot.seats
            ? Math.round((slot.seats.available / slot.seats.total) * 100)
            : 0;
          return (
            <li key={slot.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setSelectedId(slot.id)}
                className={cx(
                  'w-full cursor-pointer rounded-card border-[1.5px] px-4 py-3 text-left transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand',
                  on
                    ? 'border-brand bg-brand-soft/60'
                    : 'border-line bg-surface hover:border-brand-line',
                )}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <time
                    dateTime={slot.startsAt}
                    className="text-heading font-bold tabular-nums"
                  >
                    {formatSeoulParts(slot.startsAt).time}
                  </time>
                  <span className="text-caption text-fg-muted tabular-nums">
                    {out
                      ? '매진'
                      : slot.seats
                        ? `잔여 ${slot.seats.available} / ${slot.seats.total}석`
                        : '잔여 좌석 확인 불가'}
                  </span>
                </span>
                {slot.seats && (
                  <span
                    aria-hidden="true"
                    className="mt-2 block h-1.5 overflow-hidden rounded-pill bg-line"
                  >
                    <span
                      className="block h-full rounded-pill bg-brand transition-[width] duration-300 motion-reduce:transition-none"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {grades.length > 0 && (
        <ul
          aria-label="좌석 등급과 가격"
          className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1.5 px-5 pt-4 text-caption max-[374px]:grid-cols-1 sm:px-6"
        >
          {grades.map((item) => (
            <li key={item.grade} className="flex items-center gap-1.5">
              <i
                aria-hidden="true"
                className={cx(
                  'size-3 shrink-0 rounded-[4px] border-[1.5px]',
                  item.color,
                )}
              />
              <span className="text-fg-muted">{item.grade}</span>
              <b className="ml-auto font-bold whitespace-nowrap tabular-nums">
                {formatWon(item.price)}
              </b>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 grid gap-2.5 border-t border-line bg-canvas/60 px-5 py-4 sm:px-6">
        {soldOut(selected) ? (
          <Button
            disabled
            fullWidth
            className="min-h-12 text-body font-bold break-keep"
          >
            <span
              key={selected.id}
              className="inline-block motion-safe:animate-value-swap"
            >
              {day} {time} 매진
            </span>
          </Button>
        ) : (
          <Link
            href={`/booking/${selected.id}`}
            className={cx(
              buttonClassName({ fullWidth: true }),
              'min-h-12 text-body font-bold break-keep',
            )}
          >
            <span
              key={selected.id}
              className="inline-block motion-safe:animate-value-swap"
            >
              {day} {time} 예매하기
            </span>
          </Link>
        )}
        <p className="text-center text-caption text-fg-muted">
          예매가 몰리면 대기열을 거쳐 입장해요.
        </p>
      </div>
    </>
  );
}
