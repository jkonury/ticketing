import Link from 'next/link';
import { ArrowLeft, CalendarDays, MapPin } from 'lucide-react';
import type { PerformanceDetailView } from '@/server/aggregate/performance-detail';
import { bookingLabel } from '@/lib/labels';
import { formatSeoulParts } from '@/lib/datetime';
import { Page } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Poster } from '@/components/ui/poster';
import { genreLabels } from '@/lib/performance-genre';

export function PerformanceDetail({ view }: { view: PerformanceDetailView }) {
  return (
    <Page className="pt-3 md:pt-5">
      <Link
        href="/#performances"
        className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-control text-caption font-semibold text-fg-muted hover:text-brand md:mb-6"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        공연 목록
      </Link>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8">
        <div className="detail-hero stage-enter grid grid-cols-[clamp(5rem,24vw,8rem)_minmax(0,1fr)] items-center gap-4 rounded-card border border-brand-line/45 p-4 sm:grid-cols-[minmax(8rem,2fr)_minmax(0,3fr)] sm:gap-6 sm:p-6 lg:col-start-1 lg:row-start-1">
          <Poster
            id={view.id}
            title={view.title}
            imageUrl={view.posterUrl}
            hideFallbackTitle
            eager
            className="rounded-control"
          />
          <div className="min-w-0">
            {view.genre && (
              <p className="mb-2 text-caption font-bold text-brand">
                {genreLabels[view.genre]}
              </p>
            )}
            <h1 className="text-[clamp(1.5rem,4vw,3.5rem)] leading-[1.09] font-extrabold tracking-tight break-keep wrap-anywhere">
              {view.title}
            </h1>
            <p className="mt-3 flex items-start gap-1.5 text-caption break-keep wrap-anywhere text-fg-muted sm:text-body">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {view.venue.name}
            </p>
          </div>
        </div>

        <div className="grid min-w-0 gap-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <section
            aria-labelledby="schedules-title"
            className="overflow-hidden rounded-card border border-line bg-surface"
          >
            <h2
              id="schedules-title"
              className="border-b border-line bg-brand-soft/45 px-4 py-3 text-heading font-extrabold sm:px-5"
            >
              예매 회차
            </h2>
            {view.schedules.length === 0 ? (
              <div className="p-4">
                <EmptyState title="예매할 수 있는 회차가 없어요" />
              </div>
            ) : (
              <ul className="m-0 list-none divide-y divide-line px-4 sm:px-5">
                {view.schedules.map((schedule) => {
                  const { date, time } = formatSeoulParts(schedule.startsAt);
                  const available =
                    view.availability.status === 'ok'
                      ? view.availability.data.find(
                          (item) => item.scheduleId === schedule.id,
                        )
                      : undefined;
                  return (
                    <li
                      key={schedule.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 sm:py-4"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <CalendarDays
                          aria-hidden="true"
                          className="mt-1 size-4 shrink-0 text-brand"
                        />
                        <div className="min-w-0">
                          <time
                            dateTime={schedule.startsAt}
                            className="flex flex-wrap items-baseline gap-x-1.5 font-bold tabular-nums"
                          >
                            <span>{date}</span>
                            <span>{time}</span>
                          </time>
                          {available?.availableSeats === 0 ? (
                            <Badge tone="danger" className="mt-1 w-fit">
                              매진
                            </Badge>
                          ) : (
                            <p className="mt-1 text-caption text-fg-muted tabular-nums">
                              {available
                                ? `잔여 좌석 ${available.availableSeats} / ${available.totalSeats}`
                                : '잔여 좌석 확인 불가'}
                            </p>
                          )}
                        </div>
                      </div>
                      {available?.availableSeats === 0 ? (
                        <Button disabled className="max-[374px]:w-full">
                          예매하기
                        </Button>
                      ) : (
                        <Link
                          className={`${buttonClassName()} max-[374px]:w-full`}
                          href={`/booking/${schedule.id}`}
                        >
                          예매하기
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {view.prices.length > 0 && (
            <section aria-labelledby="prices-title">
              <h2 id="prices-title" className="mb-3 text-heading font-bold">
                좌석 가격
              </h2>
              <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-2">
                {view.prices.map((price) => (
                  <li
                    key={price.grade}
                    className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 rounded-pill border border-line bg-surface px-3 py-1.5 text-caption wrap-anywhere"
                  >
                    <span className="text-fg-muted">{price.grade}</span>
                    <span className="font-bold tabular-nums">
                      {price.price.toLocaleString('ko-KR')}원
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="min-w-0 max-w-prose border-t border-line pt-5 lg:col-start-1 lg:row-start-2">
          {view.description && (
            <p className="text-body leading-relaxed break-keep wrap-anywhere whitespace-pre-line">
              {view.description}
            </p>
          )}
          {view.mine?.status === 'unavailable' && (
            <p className="mt-4 rounded-control bg-warning-soft px-4 py-3 text-caption text-warning-strong">
              예매 내역을 불러오지 못했어요
            </p>
          )}
          {view.mine?.status === 'ok' && view.mine.data.hasBooking && (
            <p className="mt-4 rounded-control bg-brand-soft px-4 py-3 text-caption text-brand-strong">
              예매 내역 있음{' '}
              {view.mine.data.statuses.map(bookingLabel).join(', ')}
            </p>
          )}
        </div>
      </div>
    </Page>
  );
}
