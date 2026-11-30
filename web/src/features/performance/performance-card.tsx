import Link from 'next/link';
import { ArrowRight, CalendarDays, MapPin } from 'lucide-react';
import { Poster } from '@/components/ui/poster';
import { cx } from '@/lib/cx';
import { formatSeoulParts } from '@/lib/datetime';
import { genreLabels } from '@/lib/performance-genre';
import type { getPerformances } from '@/server/api/catalog';

export type CatalogItem = Awaited<
  ReturnType<typeof getPerformances>
>['items'][number];

export function PerformanceCard({
  item,
  featured = false,
}: {
  item: CatalogItem;
  featured?: boolean;
}) {
  const firstStart = item.firstStartsAt
    ? formatSeoulParts(item.firstStartsAt)
    : null;

  return (
    <Link
      href={`/performances/${item.id}`}
      className={cx(
        'group grid h-full min-w-0 overflow-hidden rounded-card border bg-surface text-fg no-underline hover:shadow-overlay hover:no-underline focus-visible:shadow-overlay',
        featured &&
          'grid-cols-[minmax(0,5.25rem)_minmax(0,1fr)] items-center gap-3 border-brand-line/60 p-3 sm:grid-cols-[minmax(0,8rem)_minmax(0,1fr)] sm:gap-6 sm:p-4',
        !featured && 'grid-rows-[auto_1fr] border-line',
      )}
    >
      <Poster
        id={item.id}
        title={item.title}
        imageUrl={item.posterUrl}
        typographicGenre={featured ? undefined : (item.genre ?? null)}
        hideFallbackTitle={featured}
        eager={featured}
        className={featured ? 'rounded-control' : undefined}
      />
      <div
        className={cx(
          'flex min-w-0 flex-col items-start gap-2',
          featured ? 'self-center' : 'p-3 sm:p-4',
        )}
      >
        {item.genre && (
          <p className="text-caption font-bold text-brand-strong">
            {genreLabels[item.genre]}
          </p>
        )}
        <h3
          className={cx(
            'line-clamp-2 text-body leading-tight font-extrabold break-keep wrap-anywhere group-hover:text-brand sm:text-heading',
            featured && 'text-heading sm:text-title',
          )}
        >
          {item.title}
        </h3>
        <div className="grid min-w-0 gap-1 text-caption break-keep wrap-anywhere text-fg-muted">
          <p className="flex min-w-0 items-start gap-1.5 tabular-nums">
            <CalendarDays
              aria-hidden="true"
              className="mt-0.5 hidden size-4 shrink-0 sm:block"
            />
            {firstStart ? (
              <time dateTime={item.firstStartsAt ?? undefined}>
                <span className="inline-block">{firstStart.date}</span>{' '}
                <span className="inline-block">{firstStart.time}</span>
              </time>
            ) : (
              '회차 미정'
            )}
          </p>
          <p className="flex min-w-0 items-start gap-1.5">
            <MapPin
              aria-hidden="true"
              className="mt-0.5 hidden size-4 shrink-0 sm:block"
            />
            <span>{item.venueName}</span>
          </p>
        </div>
        <div
          className={cx(
            'mt-auto flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t pt-2',
            featured ? 'border-brand-line/60' : 'border-line',
          )}
        >
          {item.minimumPrice != null && (
            <p className="text-caption font-bold tabular-nums sm:text-body">
              {item.minimumPrice.toLocaleString('ko-KR')}원
              {item.minimumPrice > 0 && (
                <span className="font-normal text-fg-muted">부터</span>
              )}
            </p>
          )}
          {featured ? (
            <span className="flex items-center gap-1.5 text-caption font-bold text-brand-strong">
              공연 상세 <ArrowRight aria-hidden="true" size={16} />
            </span>
          ) : (
            <ArrowRight
              aria-hidden="true"
              size={16}
              className="ml-auto shrink-0 text-brand"
            />
          )}
        </div>
      </div>
    </Link>
  );
}
