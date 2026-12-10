import { Card } from '@/components/ui/card';
import type { OrganizerDashboardView } from '@/server/aggregate/organizer-dashboard';
import { formatWon } from '@/lib/money';

export function SettlementTrend({
  settlements,
}: {
  settlements: Extract<
    OrganizerDashboardView['settlements'],
    { status: 'ok' }
  >['data'];
}) {
  const totals = new Map<string, number>();
  for (const { date, payoutAmount } of settlements) {
    totals.set(date, (totals.get(date) ?? 0) + payoutAmount);
  }
  const dates = [...totals].sort(([first], [second]) =>
    first.localeCompare(second),
  );
  const max = dates.reduce(
    (largest, [, amount]) => Math.max(largest, Math.abs(amount)),
    1,
  );

  return (
    <Card className="my-5">
      <h3 className="mb-4 text-heading font-bold">일자별 정산액</h3>
      <ol className="grid gap-3">
        {dates.map(([date, amount]) => (
          <li
            key={date}
            className="grid gap-1 sm:grid-cols-[7rem_minmax(0,1fr)_minmax(8rem,auto)] sm:items-center sm:gap-3"
          >
            <time dateTime={date} className="text-caption text-fg-muted">
              {date}
            </time>
            <div
              aria-hidden="true"
              className="grid grid-cols-2 divide-x divide-line-strong rounded-pill bg-canvas"
            >
              <div className="flex h-2 justify-end">
                {amount < 0 && (
                  <span
                    className="rounded-l-pill bg-danger"
                    style={{ width: `${(-amount / max) * 100}%` }}
                  />
                )}
              </div>
              <div className="flex h-2">
                {amount > 0 && (
                  <span
                    className="rounded-r-pill bg-brand"
                    style={{ width: `${(amount / max) * 100}%` }}
                  />
                )}
              </div>
            </div>
            <span className="font-bold tabular-nums sm:text-right">
              {formatWon(amount)}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
