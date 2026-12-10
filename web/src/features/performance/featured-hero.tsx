'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown } from 'lucide-react';
import { Poster } from '@/components/ui/poster';
import { cx } from '@/lib/cx';
import { formatSeoulParts } from '@/lib/datetime';
import { genreLabels } from '@/lib/performance-genre';
import type { FeaturedSlide } from './featured';
import { formatWon } from '@/lib/money';

/** 추천 공연 포스터를 흐리게 깐 Hero. 썸네일 레일로 전환하며 자동 전환은 하지 않는다. */
export function FeaturedHero({ slides }: { slides: FeaturedSlide[] }) {
  const [index, setIndex] = useState(0);
  const slide = slides[index] ?? slides[0];
  if (!slide) return null;
  const start = slide.firstStartsAt
    ? formatSeoulParts(slide.firstStartsAt)
    : null;
  const meta = [slide.genre && genreLabels[slide.genre], slide.venueName]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      data-hero
      aria-label="추천 공연"
      className="relative isolate overflow-hidden bg-ink text-on-ink"
    >
      {slide.posterUrl && (
        <Image
          key={slide.posterUrl}
          src={slide.posterUrl}
          alt=""
          fill
          unoptimized
          aria-hidden="true"
          className="-z-20 scale-110 object-cover opacity-45 blur-2xl saturate-125"
        />
      )}
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-ink from-30% to-ink/30 md:bg-linear-to-r md:from-ink md:from-25% md:via-ink/55 md:to-ink/20" />
      <div className="mx-auto max-w-page px-4 pt-20 pb-6 md:px-6 md:pt-28 md:pb-8">
        <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-end gap-4 md:grid-cols-[minmax(0,1fr)_18.75rem] md:gap-14">
          <div className="order-last col-span-2 min-w-0 md:order-first md:col-span-1">
            <h1 className="text-caption font-bold tracking-wide text-on-ink-muted">
              공연을 만나는 자리
            </h1>
            <p className="mt-2 text-caption font-semibold text-on-ink-muted">
              {meta}
            </p>
            <h2 className="mt-1 text-[clamp(1.75rem,5vw,3.75rem)] leading-tight font-extrabold tracking-tight break-keep wrap-anywhere">
              {slide.title}
            </h2>
            <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-body text-on-ink-muted tabular-nums">
              {slide.dDay && (
                <span className="rounded-pill bg-on-ink/15 px-2 py-0.5 text-caption font-bold text-on-ink">
                  {slide.dDay}
                </span>
              )}
              {start && (
                <time dateTime={slide.firstStartsAt ?? undefined}>
                  {start.date} {start.time}
                </time>
              )}
              {slide.minimumPrice != null && (
                <span>
                  <b className="font-semibold text-on-ink">
                    {formatWon(slide.minimumPrice)}
                  </b>
                  {slide.minimumPrice > 0 && '부터'}
                </span>
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                href={`/performances/${slide.id}`}
                aria-label={`${slide.title} 공연 상세 보기`}
                className="inline-flex min-h-11 items-center rounded-control bg-white px-5 text-body font-bold text-fg no-underline hover:bg-brand-soft hover:no-underline focus-visible:outline-white"
              >
                공연 상세 보기
              </Link>
              <a
                href="#performances"
                className="inline-flex min-h-11 items-center gap-2 rounded-control border border-on-ink/40 px-4 text-body font-semibold text-on-ink no-underline hover:bg-on-ink/10 hover:no-underline focus-visible:outline-white"
              >
                공연 둘러보기 <ArrowDown aria-hidden="true" size={16} />
              </a>
            </div>
          </div>
          <div className="order-first md:order-last">
            <Poster
              id={slide.id}
              title={slide.title}
              imageUrl={slide.posterUrl}
              genre={slide.genre}
              eager
              className="rounded-card shadow-float md:rotate-1"
            />
          </div>
        </div>
        <div
          role="group"
          aria-label="추천 공연 선택"
          className="mt-6 flex items-center gap-3.5"
        >
          {slides.map((item, i) => (
            <button
              key={item.id}
              type="button"
              aria-label={`${item.title} 보기`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={cx(
                'relative -m-1.5 flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent p-1.5',
                'focus-visible:outline-2 focus-visible:outline-white',
              )}
            >
              <span
                className={cx(
                  'block w-11 overflow-hidden rounded-[6px] outline-2 outline-offset-2 transition-opacity motion-reduce:transition-none',
                  i === index
                    ? 'opacity-100 outline-white'
                    : 'opacity-50 outline-transparent',
                )}
              >
                <Poster
                  id={item.id}
                  title={item.title}
                  imageUrl={item.posterUrl}
                />
              </span>
            </button>
          ))}
          <span className="ml-1 text-caption text-on-ink-muted tabular-nums">
            <b className="text-on-ink">{index + 1}</b> / {slides.length}
          </span>
        </div>
      </div>
    </section>
  );
}
