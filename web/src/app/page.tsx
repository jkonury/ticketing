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
  const featured =
    !genre && !pageCursor
      ? (page.items.find((item) => item.posterUrl && item.firstStartsAt) ??
        page.items.find((item) => item.firstStartsAt) ??
        page.items[0])
      : undefined;
  const items = featured
    ? page.items.filter((item) => item.id !== featured.id)
    : page.items;

  return (
    <Page className="pt-4 md:pt-6">
      <section className="catalog-hero relative isolate flex min-h-84 items-end overflow-hidden rounded-card px-5 py-6 text-white sm:min-h-110 sm:px-10 sm:py-10 lg:min-h-128 lg:px-12">
        <Image
          src="/images/auditorium.webp"
          alt=""
          fill
          preload
          sizes="(min-width: 1120px) 1072px, calc(100vw - 32px)"
          className="catalog-hero-image -z-20 object-cover object-[39%_center] sm:object-[center_60%]"
        />
        <div className="max-w-2xl">
          <h1 className="text-[clamp(2rem,6.5vw,4.5rem)] leading-[1.02] font-extrabold tracking-tight break-keep">
            <span className="hero-line block">공연을 만나는</span>
            <span className="hero-line block">가장 가까운 자리</span>
          </h1>
          <div className="mt-6 flex flex-wrap gap-2">
            {featured && (
              <Link
                href={`/performances/${featured.id}`}
                className={buttonClassName()}
              >
                추천 공연 보기 <ArrowRight aria-hidden="true" size={16} />
              </Link>
            )}
            <a
              href="#performances"
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-white/55 bg-fg/65 px-3 text-caption font-semibold text-white no-underline hover:bg-fg hover:no-underline focus-visible:outline-white"
            >
              공연 둘러보기 <ArrowDown aria-hidden="true" size={16} />
            </a>
          </div>
        </div>
      </section>

      {featured && (
        <section
          aria-labelledby="featured"
          className="mt-section reveal-section lg:mt-section-wide"
        >
          <h2
            id="featured"
            className="mb-4 text-title font-extrabold tracking-tight"
          >
            추천 공연
          </h2>
          <PerformanceCard item={featured} featured />
        </section>
      )}

      <section
        aria-labelledby="performances"
        className="mt-section md:mt-section-wide lg:mt-section-major"
      >
        <h2
          id="performances"
          tabIndex={-1}
          className="mb-3 scroll-mt-20 text-title font-extrabold tracking-tight md:scroll-mt-24"
        >
          공연 목록
        </h2>
        <nav
          aria-label="공연 장르"
          className="mb-6 flex flex-wrap gap-1 border-b border-line pb-2 sm:gap-2"
        >
          {[undefined, ...performanceGenre.options].map((option) => (
            <Link
              key={option ?? 'all'}
              href={catalogHref(option)}
              aria-current={option === genre ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-caption font-semibold whitespace-nowrap no-underline hover:bg-brand-soft hover:text-brand-strong hover:no-underline sm:px-4',
                option === genre ? 'bg-brand text-on-brand' : 'text-fg-muted',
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
            더 보기
          </Link>
        )}
      </section>
    </Page>
  );
}
