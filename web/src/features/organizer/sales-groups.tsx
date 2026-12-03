import { Badge } from '@/components/ui/badge';
import { RecordTable } from '@/components/ui/record-table';
import { formatSeoul } from '@/lib/datetime';
import type { OrganizerDashboardView } from '@/server/aggregate/organizer-dashboard';

const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

type Schedules = OrganizerDashboardView['schedules'];

/** 공연 단위로 묶은 판매 현황. 펼치면 회차 행을 보여 준다. */
export function SalesGroups({ schedules }: { schedules: Schedules }) {
  const groups = new Map<number, Schedules>();
  for (const schedule of schedules) {
    groups.set(schedule.performanceId, [
      ...(groups.get(schedule.performanceId) ?? []),
      schedule,
    ]);
  }
  return (
    <div className="my-5 grid gap-3">
      {[...groups].map(([performanceId, items]) => {
        const totalSeats = items.reduce(
          (sum, item) => sum + item.totalSeats,
          0,
        );
        const soldSeats = items.reduce((sum, item) => sum + item.soldSeats, 0);
        const amount = items.reduce(
          (sum, item) => sum + item.confirmedAmount,
          0,
        );
        const rate = totalSeats
          ? Math.round((soldSeats / totalSeats) * 100)
          : 0;
        return (
          <details
            key={performanceId}
            className="group rounded-card border border-line bg-surface"
          >
            <summary className="grid cursor-pointer list-none gap-2 p-4 focus-visible:outline-3 focus-visible:outline-brand sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-center sm:gap-6">
              <span className="min-w-0 font-bold wrap-anywhere">
                {items[0].performanceTitle}
                <Badge className="ml-2" tone="neutral">
                  회차 {items.length}개
                </Badge>
              </span>
              <span className="grid gap-1">
                <span className="text-caption text-fg-muted tabular-nums">
                  {soldSeats} / {totalSeats}석 · {rate}%
                </span>
                <span
                  aria-hidden="true"
                  className="h-2 overflow-hidden rounded-pill bg-canvas"
                >
                  <span
                    className="block h-full rounded-pill bg-brand"
                    style={{ width: `${rate}%` }}
                  />
                </span>
              </span>
              <span className="flex items-center justify-between gap-3 font-bold tabular-nums sm:justify-end">
                {won(amount)}
                <span
                  aria-hidden="true"
                  className="text-fg-muted transition-transform motion-reduce:transition-none group-open:rotate-180"
                >
                  ▾
                </span>
              </span>
            </summary>
            <div className="border-t border-line px-4">
              <RecordTable
                label={`${items[0].performanceTitle} 회차별 판매 현황`}
                items={items}
                getKey={(item) => item.scheduleId}
                rowHeading={{
                  label: '회차',
                  cell: (item) => formatSeoul(item.startsAt),
                }}
                columns={[
                  {
                    label: '판매 / 전체',
                    cell: (item) => `${item.soldSeats} / ${item.totalSeats}석`,
                  },
                  {
                    label: '확정 금액',
                    cell: (item) => won(item.confirmedAmount),
                  },
                ]}
              />
            </div>
          </details>
        );
      })}
    </div>
  );
}
