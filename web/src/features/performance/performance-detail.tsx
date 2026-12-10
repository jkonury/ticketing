import { Fragment } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, MapPin } from 'lucide-react';
import type { PerformanceDetailView } from '@/server/aggregate/performance-detail';
import { bookingLabel } from '@/lib/labels';
import { formatSeoulMonthDay } from '@/lib/datetime';
import { formatNumber, formatWon, priceRange } from '@/lib/money';
import { seatGradeColors } from '@/lib/seat-grade';
import { cx } from '@/lib/cx';
import { Poster } from '@/components/ui/poster';
import { genreLabels } from '@/lib/performance-genre';
import { BookingPanel, type PanelSchedule } from './booking-panel';

function period(schedules: { startsAt: string }[]) {
  if (schedules.length === 0) return '회차 미정';
  const times = schedules.map((item) => item.startsAt).sort();
  const first = formatSeoulMonthDay(times[0]);
  const last = formatSeoulMonthDay(times[times.length - 1]);
  return first === last ? first : `${first} – ${last}`;
}

export function PerformanceDetail({ view }: { view: PerformanceDetailView }) {
  const grades = seatGradeColors(view.prices);
  const range = priceRange(view.prices.map((item) => item.price));
  const panelSchedules: PanelSchedule[] = view.schedules.map((schedule) => {
    const found =
      view.availability.status === 'ok'
        ? view.availability.data.find((item) => item.scheduleId === schedule.id)
        : undefined;
    return {
      id: schedule.id,
      startsAt: schedule.startsAt,
      seats: found
        ? { available: found.availableSeats, total: found.totalSeats }
        : null,
    };
  });
  const sectionsOf = (grade: string) =>
    view.layout?.status === 'ok'
      ? view.layout.data.gradeSections.find((item) => item.grade === grade)
          ?.sections
      : undefined;
  const facts = [
    { label: '기간', value: period(view.schedules) },
    { label: '공연장', value: view.venue.name },
    { label: '회차', value: `${view.schedules.length}회` },
    ...(range ? [{ label: '가격', value: range }] : []),
  ];

  return (
    <main>
      <section
        data-hero
        aria-label="공연 개요"
        className="relative isolate overflow-hidden bg-ink text-on-ink"
      >
        {view.posterUrl && (
          <Image
            src={view.posterUrl}
            alt=""
            fill
            unoptimized
            aria-hidden="true"
            className="-z-20 scale-110 object-cover opacity-50 blur-2xl saturate-125"
          />
        )}
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-ink to-ink/60" />
        <div className="mx-auto max-w-page px-4 pt-20 pb-10 md:px-6 md:pt-28 lg:pb-44">
          <Link
            href="/#performances"
            className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-control text-caption font-semibold text-on-ink-muted hover:text-on-ink focus-visible:outline-white"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            공연 목록
          </Link>
          <div className="grid grid-cols-[clamp(5.5rem,26vw,8rem)_minmax(0,1fr)] items-end gap-4 sm:gap-6 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10 lg:pr-[26rem]">
            <Poster
              id={view.id}
              title={view.title}
              imageUrl={view.posterUrl}
              genre={view.genre ?? null}
              eager
              className="rounded-card shadow-float"
            />
            <div className="min-w-0">
              {view.genre && (
                <p className="mb-2 text-caption font-bold text-on-ink-muted">
                  {genreLabels[view.genre]}
                </p>
              )}
              <h1 className="text-[clamp(1.5rem,5vw,3.25rem)] leading-[1.1] font-extrabold tracking-tight break-keep wrap-anywhere">
                {view.title}
              </h1>
            </div>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-on-ink/15 pt-5 tabular-nums sm:flex sm:flex-wrap sm:gap-0 lg:pr-[26rem]">
            {facts.map((fact) => (
              <div
                key={fact.label}
                className="min-w-0 sm:mr-6 sm:border-r sm:border-on-ink/15 sm:pr-6 sm:last:mr-0 sm:last:border-0 sm:last:pr-0"
              >
                <dt className="text-caption text-on-ink-muted">{fact.label}</dt>
                <dd className="m-0 mt-0.5 font-bold break-keep wrap-anywhere">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mx-auto grid max-w-page items-start gap-x-12 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_25rem] lg:py-10">
        <section
          aria-labelledby="schedules-title"
          className="relative z-10 overflow-hidden rounded-card border border-line bg-surface shadow-float lg:sticky lg:top-24 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:-mt-40"
        >
          <h2
            id="schedules-title"
            className="px-5 pt-5 text-heading font-extrabold sm:px-6"
          >
            날짜와 회차 선택
          </h2>
          <BookingPanel
            schedules={panelSchedules}
            grades={grades.map(({ grade, price, color }) => ({
              grade,
              price,
              color,
            }))}
          />
        </section>

        {view.prices.length > 0 && (
          <section
            aria-labelledby="prices-title"
            className="min-w-0 lg:col-start-1 lg:row-start-2"
          >
            <h2 id="prices-title" className="mb-3 text-title font-extrabold">
              좌석 등급과 가격
            </h2>
            <table className="w-full border-collapse tabular-nums">
              <tbody>
                {grades.map(({ grade, price, color }) => {
                  const sections = sectionsOf(grade);
                  return (
                    <tr key={grade} className="border-b border-line">
                      <th
                        scope="row"
                        className="py-3.5 pr-3 text-left font-bold"
                      >
                        <span className="flex items-center gap-2.5">
                          <i
                            aria-hidden="true"
                            className={cx(
                              'size-3 shrink-0 rounded-[4px] border-[1.5px]',
                              color,
                            )}
                          />
                          {grade}
                        </span>
                      </th>
                      <td className="px-2 py-3.5 text-caption text-fg-muted">
                        {view.layout?.status === 'unavailable'
                          ? '구역 정보 조회 실패'
                          : sections
                            ? sections.map((name, i) => (
                                <Fragment key={name}>
                                  {i > 0 && ' '}
                                  <span className="inline-block">
                                    {name}구역{i < sections.length - 1 && ','}
                                  </span>
                                </Fragment>
                              ))
                            : null}
                      </td>
                      <td className="py-3.5 pl-3 text-right font-bold whitespace-nowrap">
                        {formatWon(price)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {view.description && (
            <section aria-labelledby="intro-title">
              <h2 id="intro-title" className="mb-3 text-title font-extrabold">
                공연 소개
              </h2>
              <p className="max-w-prose text-body leading-relaxed break-keep wrap-anywhere whitespace-pre-line text-fg">
                {view.description}
              </p>
            </section>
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

        <section
          aria-labelledby="venue-title"
          className="min-w-0 lg:col-start-1 lg:row-start-3"
        >
          <h2 id="venue-title" className="mb-3 text-title font-extrabold">
            공연장
          </h2>
          <div className="flex items-center gap-4 rounded-card border border-line bg-surface p-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-card bg-brand-soft text-brand">
              <MapPin aria-hidden="true" size={24} />
            </span>
            <div className="min-w-0">
              <p className="font-bold wrap-anywhere">{view.venue.name}</p>
              <p className="text-caption text-fg-muted tabular-nums">
                {view.layout?.status === 'ok'
                  ? `${view.layout.data.sectionCount}개 구역 · ${formatNumber(view.layout.data.seatCount)}석`
                  : view.layout?.status === 'unavailable'
                    ? '좌석 배치 조회 실패'
                    : '회차가 생기면 좌석 배치를 보여 드려요'}
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
