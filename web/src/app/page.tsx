import Link from 'next/link';
import Image from 'next/image';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import { getPerformances } from '@/server/api/catalog';
import { formatSeoulParts } from '@/lib/datetime';
import { Page } from '@/components/layout/page';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Poster } from '@/components/ui/poster';
import { cx } from '@/lib/cx';
import {
  genreLabels,
  performanceGenre,
  type PerformanceGenre,
} from '@/lib/performance-genre';

function catalogHref(genre?: PerformanceGenre, cursor?: number) {
  const query = new URLSearchParams();
  if (genre) query.set('genre', genre);
  if (cursor) query.set('cursor', String(cursor));
  return query.size > 0 ? `/?${query}#performances` : '/#performances';
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; genre?: string }>;
}) {
  const { cursor, genre: requestedGenre } = await searchParams;
  const genre = performanceGenre.safeParse(requestedGenre).data;
  const parsed = cursor ? Number(cursor) : undefined;
  const page = await getPerformances(
    parsed && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined,
    undefined,
    genre,
  );
  return (
    <Page className="pt-4 md:pt-6">
      <div className="catalog-hero relative isolate flex min-h-60 items-end overflow-hidden rounded-card px-5 py-6 text-white sm:min-h-68 sm:px-10 sm:py-7 lg:px-12">
        <Image
          src="/images/auditorium.webp"
          alt=""
          fill
          preload
          sizes="(min-width: 1120px) 1072px, calc(100vw - 32px)"
          className="-z-20 object-cover object-[39%_center] sm:object-[center_60%]"
        />
        <div className="max-w-xl">
          <h1 className="text-[clamp(2rem,5.5vw,4rem)] leading-[1.05] font-extrabold tracking-tight break-keep">
            공연을 만나는 <br />
            가장 가까운 자리
          </h1>
          <a
            href="#performances"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-control border border-white/55 bg-fg/60 px-3 text-caption font-semibold text-white no-underline hover:bg-fg hover:no-underline focus-visible:outline-white sm:mt-6"
          >
            공연 둘러보기 <ArrowDown aria-hidden="true" size={16} />
          </a>
        </div>
      </div>

      <section aria-labelledby="performances" className="mt-8 md:mt-10">
        <h2
          id="performances"
          tabIndex={-1}
          className="mb-2 scroll-mt-20 text-title font-extrabold tracking-tight md:scroll-mt-24"
        >
          공연 목록
        </h2>
        <nav
          aria-label="공연 장르"
          className="mb-4 flex flex-wrap items-center gap-x-1 border-b border-line sm:gap-x-3"
        >
          {[undefined, ...performanceGenre.options].map((option) => (
            <Link
              key={option ?? 'all'}
              href={catalogHref(option)}
              aria-current={option === genre ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-11 flex-auto items-center justify-center border-b-2 px-0.5 text-caption font-semibold whitespace-nowrap no-underline hover:text-brand hover:no-underline sm:flex-none sm:px-3 sm:text-body',
                option === genre
                  ? 'border-brand text-brand'
                  : 'border-transparent text-fg-muted',
              )}
            >
              {option ? genreLabels[option] : '전체'}
            </Link>
          ))}
        </nav>
        {page.items.length === 0 && (
          <EmptyState
            title={
              genre
                ? `${genreLabels[genre]} 공연이 없어요`
                : '등록된 공연이 없어요'
            }
          />
        )}
        <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-4">
          {page.items.map((item) => {
            const firstStart = item.firstStartsAt
              ? formatSeoulParts(item.firstStartsAt)
              : null;
            return (
              <li key={item.id} className="min-w-0">
                <Link
                  href={`/performances/${item.id}`}
                  className="group block h-full rounded-card text-fg no-underline hover:no-underline"
                >
                  <Poster
                    id={item.id}
                    title={item.title}
                    imageUrl={item.posterUrl}
                    hideFallbackTitle
                    className="rounded-card"
                  />
                  <div className="flex flex-col gap-1 pt-3">
                    {item.genre && (
                      <p className="text-caption font-bold text-brand">
                        {genreLabels[item.genre]}
                      </p>
                    )}
                    <h3 className="flex items-start justify-between gap-1.5 text-body leading-snug font-bold group-hover:text-brand sm:text-heading">
                      <span className="line-clamp-2 break-keep wrap-anywhere">
                        {item.title}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-brand"
                      />
                    </h3>
                    <p className="line-clamp-2 text-caption break-keep wrap-anywhere text-fg-muted">
                      {item.venueName}
                    </p>
                    {firstStart ? (
                      <time
                        dateTime={item.firstStartsAt ?? undefined}
                        className="text-caption text-fg-muted tabular-nums"
                      >
                        <span className="inline-block">{firstStart.date}</span>{' '}
                        <span className="inline-block">{firstStart.time}</span>
                      </time>
                    ) : (
                      <p className="text-caption text-fg-muted">회차 미정</p>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
        {page.nextCursor != null && (
          <Link
            className={cx(buttonClassName({ variant: 'secondary' }), 'mt-4')}
            href={catalogHref(genre, page.nextCursor)}
          >
            더 보기
          </Link>
        )}
      </section>
    </Page>
  );
}
