import Link from 'next/link';
import { ArrowLeft, MapPin } from 'lucide-react';
import type { PerformanceDetailView } from '@/server/aggregate/performance-detail';
import { bookingLabel } from '@/lib/labels';
import { formatSeoul } from '@/lib/datetime';
import { Page } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Poster } from '@/components/ui/poster';
import { genreLabels } from '@/lib/performance-genre';

export function PerformanceDetail({ view }: { view: PerformanceDetailView }) {
  return (
    <Page className="pt-3 md:pt-5">
      <Link
        href="/"
        className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-control text-caption font-semibold text-fg-muted hover:text-brand md:mb-6"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        공연 목록
      </Link>

      <div className="grid grid-cols-[clamp(5rem,24vw,8rem)_minmax(0,1fr)] items-start gap-x-4 gap-y-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-x-8 sm:gap-y-3 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-12">
        <Poster
          id={view.id}
          title={view.title}
          imageUrl={view.posterUrl}
          hideFallbackTitle
          eager
          className="rounded-card sm:row-span-2"
        />
        <div className="self-center sm:self-end">
          {view.genre && (
            <p className="mb-2 text-caption font-bold text-brand">
              {genreLabels[view.genre]}
            </p>
          )}
          <h1 className="text-[clamp(1.5rem,4.2vw,3.5rem)] leading-[1.12] font-extrabold tracking-tight break-keep wrap-anywhere">
            {view.title}
          </h1>
          <p className="mt-3 flex items-start gap-1.5 text-caption break-keep wrap-anywhere text-fg-muted sm:text-body">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {view.venue.name}
          </p>
        </div>
        <div className="col-span-2 min-w-0 max-w-prose self-start sm:col-span-1">
          <p className="text-body leading-relaxed break-keep wrap-anywhere whitespace-pre-line">
            {view.description}
          </p>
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

      <div className="mt-8 grid items-start gap-8 border-t border-line pt-6 md:mt-12 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-8 md:pt-8 lg:gap-12">
        <section aria-labelledby="schedules-title">
          <h2 id="schedules-title" className="mb-4 text-heading font-bold">
            예매 회차
          </h2>
          {view.schedules.length === 0 ? (
            <EmptyState title="예매할 수 있는 회차가 없어요" />
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {view.schedules.map((schedule) => {
                const available =
                  view.availability.status === 'ok'
                    ? view.availability.data.find(
                        (item) => item.scheduleId === schedule.id,
                      )
                    : undefined;
                return (
                  <li key={schedule.id}>
                    <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <div>
                        <time
                          dateTime={schedule.startsAt}
                          className="font-bold tabular-nums"
                        >
                          {formatSeoul(schedule.startsAt)}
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
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {view.prices.length > 0 && (
          <section aria-labelledby="prices-title">
            <h2 id="prices-title" className="mb-4 text-heading font-bold">
              좌석 가격
            </h2>
            <Card padding="none">
              <ul className="m-0 list-none divide-y divide-line p-0">
                {view.prices.map((price) => (
                  <li
                    key={price.grade}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <span className="text-fg-muted">{price.grade}</span>
                    <span className="font-bold tabular-nums">
                      {price.price.toLocaleString('ko-KR')}원
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        )}
      </div>
    </Page>
  );
}
