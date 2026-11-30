import Link from 'next/link';
import Image from 'next/image';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { getPerformances } from '@/server/api/catalog';
import { PerformanceCard } from '@/features/performance/performance-card';
import { Page } from '@/components/layout/page';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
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
  const parsed = Number(cursor);
  const pageCursor =
    Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  const page = await getPerformances(pageCursor, undefined, genre);
  const isFrontPage = !genre && !pageCursor;
  const featured =
    isFrontPage && page.items.length > 1
      ? (page.items.find((item) => item.posterUrl && item.firstStartsAt) ??
        page.items.find((item) => item.firstStartsAt) ??
        page.items[0])
      : undefined;
  const items = featured
    ? page.items.filter((item) => item.id !== featured.id)
    : page.items;
  const CatalogHeading = isFrontPage ? 'h2' : 'h1';

  return (
    <Page className="pt-4 md:pt-6">
      {isFrontPage && (
        <div
          className={cx(
            'grid gap-3 sm:gap-4',
            featured && 'lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]',
          )}
        >
          <section className="catalog-hero relative isolate flex min-h-52 items-end self-start overflow-hidden rounded-card p-5 text-white sm:min-h-68 sm:p-8 lg:min-h-84 lg:p-9">
            <Image
              src="/images/auditorium.webp"
              alt=""
              fill
              preload
              sizes={
                featured
                  ? '(min-width: 1120px) 642px, (min-width: 1024px) 60vw, calc(100vw - 32px)'
                  : '(min-width: 1120px) 1072px, calc(100vw - 32px)'
              }
              className="catalog-hero-image -z-20 object-cover object-[65%_center] sm:object-[center_60%]"
            />
            <div className="max-w-2xl">
              <h1 className="text-[clamp(1.875rem,5.5vw,3.75rem)] leading-[1.06] font-extrabold tracking-tight break-keep">
                <span className="hero-line block">공연을 만나는</span>
                <span className="hero-line block">가장 가까운 자리</span>
              </h1>
              <a
                href="#performances"
                className="mt-4 inline-flex min-h-11 items-center gap-3 rounded-control bg-white px-4 text-caption font-bold text-fg no-underline hover:bg-brand-soft hover:no-underline focus-visible:outline-white sm:mt-6"
              >
                공연 둘러보기 <ArrowDown aria-hidden="true" size={16} />
              </a>
            </div>
          </section>

          {featured && (
            <section
              aria-labelledby="featured"
              className="flex min-w-0 flex-col rounded-card border border-brand-line/60 bg-brand-soft/45 p-4 sm:p-5"
            >
              <h2
                id="featured"
                className="mb-3 text-caption font-bold text-brand-strong"
              >
                추천 공연
              </h2>
              <PerformanceCard item={featured} featured />
            </section>
          )}
        </div>
      )}

      <section
        aria-labelledby="performances"
        className={isFrontPage ? 'mt-section md:mt-section-wide' : undefined}
      >
        <CatalogHeading
          id="performances"
          tabIndex={-1}
          className="mb-3 scroll-mt-20 text-title font-extrabold tracking-tight md:scroll-mt-24 md:text-[2.25rem]"
        >
          공연 목록
        </CatalogHeading>
        <nav
          aria-label="공연 장르"
          className="mb-5 flex flex-wrap gap-x-0.5 border-b border-line sm:mb-6 sm:gap-x-2"
        >
          {[undefined, ...performanceGenre.options].map((option) => (
            <Link
              key={option ?? 'all'}
              href={catalogHref(option)}
              aria-current={option === genre ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-11 min-w-11 items-center justify-center rounded-t-control border-b-2 px-1.5 text-caption font-semibold whitespace-nowrap no-underline hover:bg-brand-soft/50 hover:text-brand-strong hover:no-underline sm:px-4',
                option === genre
                  ? 'border-brand bg-brand-soft/50 text-brand-strong'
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
        {items.length > 0 && (
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 sm:gap-5">
            {items.map((item) => (
              <li key={item.id} className="min-w-0">
                <PerformanceCard item={item} />
              </li>
            ))}
          </ul>
        )}
        {page.nextCursor != null && (
          <Link
            className={cx(buttonClassName({ variant: 'secondary' }), 'mt-6')}
            href={catalogHref(genre, page.nextCursor)}
          >
            다음 공연 목록 <ArrowRight aria-hidden="true" size={16} />
          </Link>
        )}
      </section>
    </Page>
  );
}
