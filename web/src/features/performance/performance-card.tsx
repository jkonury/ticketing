import Link from 'next/link';
import { Poster } from '@/components/ui/poster';
import { dDayLabel, formatSeoulParts } from '@/lib/datetime';
import { genreLabels } from '@/lib/performance-genre';
import type { getPerformances } from '@/server/api/catalog';
import { formatWon } from '@/lib/money';

export type CatalogItem = Awaited<
  ReturnType<typeof getPerformances>
>['items'][number];

export function PerformanceCard({
  item,
  now,
}: {
  item: CatalogItem;
  /** D-day 기준 시각. 서버에서 한 번 정해 목록 전체가 같은 값을 쓴다. */
  now: Date;
}) {
  const firstStart = item.firstStartsAt
    ? formatSeoulParts(item.firstStartsAt)
    : null;
  const dDay = item.firstStartsAt ? dDayLabel(item.firstStartsAt, now) : null;
  const meta = [item.genre && genreLabels[item.genre], item.venueName]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={`/performances/${item.id}`}
      className="group block h-full min-w-0 rounded-card text-fg no-underline hover:no-underline"
    >
      <div className="relative transition-transform motion-reduce:transition-none motion-safe:group-hover:-translate-y-1">
        <Poster
          id={item.id}
          title={item.title}
          imageUrl={item.posterUrl}
          genre={item.genre ?? null}
          className="rounded-card"
        />
        {dDay && (
          <span className="absolute top-2.5 right-2.5 z-1 rounded-pill bg-ink/75 px-2 py-0.5 text-caption font-bold text-on-ink tabular-nums backdrop-blur-sm">
            {dDay}
          </span>
        )}
      </div>
      <div className="grid min-w-0 gap-1 px-0.5 pt-3">
        <p className="text-caption break-keep wrap-anywhere text-fg-muted">
          {meta}
        </p>
        <h3 className="line-clamp-2 text-body leading-snug font-bold break-keep wrap-anywhere group-hover:text-brand sm:text-heading">
          {item.title}
        </h3>
        <p className="text-caption break-keep text-fg-muted tabular-nums">
          {firstStart ? (
            <time dateTime={item.firstStartsAt ?? undefined}>
              <span className="inline-block">{firstStart.date}</span>{' '}
              <span className="inline-block">{firstStart.time}</span>
            </time>
          ) : (
            '회차 미정'
          )}
        </p>
        {item.minimumPrice != null && (
          <p className="text-caption font-bold tabular-nums sm:text-body">
            {formatWon(item.minimumPrice)}
            {item.minimumPrice > 0 && (
              <span className="font-normal text-fg-muted">부터</span>
            )}
          </p>
        )}
      </div>
    </Link>
  );
}
