import Link from 'next/link';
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
        'catalog-card group grid h-full min-w-0 content-start overflow-hidden rounded-card border border-line bg-surface text-fg no-underline hover:no-underline',
        featured &&
          'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
      )}
    >
      <Poster
        id={item.id}
        title={item.title}
        imageUrl={item.posterUrl}
        typographicGenre={item.genre ?? null}
        eager={featured}
        className={
          featured ? 'min-h-44 sm:min-h-78 sm:before:hidden' : undefined
        }
      />
      <div
        className={cx(
          'grid min-w-0 content-center gap-2 p-3 sm:p-5',
          featured && 'sm:p-8',
        )}
      >
        {item.genre && (
          <p className="w-fit rounded-pill bg-brand-soft px-2 py-0.5 text-caption font-bold text-brand-strong">
            {genreLabels[item.genre]}
          </p>
        )}
        <h3
          className={cx(
            'text-body leading-snug font-extrabold break-keep wrap-anywhere group-hover:text-brand sm:text-heading',
            featured && 'text-heading sm:text-title lg:text-[2.5rem]',
          )}
        >
          {item.title}
        </h3>
        <p className="text-caption break-keep wrap-anywhere text-fg-muted">
          {item.venueName}
        </p>
        <p className="text-caption text-fg-muted tabular-nums">
          {firstStart ? (
            <time dateTime={item.firstStartsAt ?? undefined}>
              {firstStart.date} {firstStart.time}
            </time>
          ) : (
            '회차 미정'
          )}
        </p>
        {item.minimumPrice != null && (
          <p className="text-body font-bold tabular-nums">
            {item.minimumPrice.toLocaleString('ko-KR')}원
            {item.minimumPrice > 0 ? '부터' : ''}
          </p>
        )}
      </div>
    </Link>
  );
}
