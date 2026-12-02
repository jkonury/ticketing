import { Check } from 'lucide-react';
import { Poster } from '@/components/ui/poster';
import { cx } from '@/lib/cx';
import { formatSeoul } from '@/lib/datetime';

const steps = [
  { id: 'queue', label: '대기열' },
  { id: 'seats', label: '좌석 선택' },
  { id: 'payment', label: '결제' },
] as const;

type StepId = (typeof steps)[number]['id'];

/** 대기열·좌석·결제 진행 단계. 넓은 화면은 점과 글자, 모바일은 진행 막대로 보인다. */
export function BookingProgress({
  current,
  className,
}: {
  current: StepId;
  className?: string;
}) {
  const currentIndex = steps.findIndex((step) => step.id === current);
  return (
    <ol
      role="list"
      aria-label="예매 진행 단계"
      className={cx(
        'm-0 grid list-none grid-cols-3 gap-1 p-0 md:flex md:items-center md:gap-3',
        className,
      )}
    >
      {steps.map(({ id, label }, index) => {
        const completed = index < currentIndex;
        const active = id === current;
        return (
          <li
            key={id}
            aria-current={active ? 'step' : undefined}
            className={cx(
              'flex min-w-0 items-center gap-1.5 text-caption font-semibold',
              completed && 'text-brand',
              active && 'text-fg',
              index > currentIndex && 'text-fg-muted',
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                'h-1 flex-1 rounded-pill md:hidden',
                completed && 'bg-brand-line',
                active && 'bg-brand',
                index > currentIndex && 'bg-line',
              )}
            />
            <span
              aria-hidden="true"
              className={cx(
                'hidden size-5.5 shrink-0 place-items-center rounded-full border-[1.5px] md:grid',
                completed && 'border-brand-soft bg-brand-soft text-brand',
                active && 'border-brand bg-brand text-on-brand',
                index > currentIndex && 'border-line-strong',
              )}
            >
              {completed ? (
                <Check className="size-3.5" />
              ) : active ? (
                <span className="size-2 rounded-full bg-on-brand" />
              ) : null}
            </span>
            <span className="sr-only md:not-sr-only md:whitespace-nowrap">
              {label}
            </span>
            {completed && <span className="sr-only"> 완료</span>}
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className="ml-1 hidden h-px w-6 bg-line md:block"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** 대기열·좌석·결제 화면 상단의 한 줄 머리글: 포스터 썸네일, 공연명, 일시, 진행 단계. */
export function FlowHeader({
  title,
  startsAt,
  venueName,
  performanceId,
  posterUrl,
  current,
}: {
  title: string;
  startsAt: string;
  venueName?: string;
  performanceId: number;
  posterUrl?: string | null;
  current: StepId;
}) {
  const currentIndex = steps.findIndex((step) => step.id === current);
  return (
    <div className="border-b border-line bg-surface">
      <div className="mx-auto max-w-page px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 md:flex-nowrap md:gap-5">
          <div className="w-9 shrink-0 md:w-10">
            <Poster
              id={performanceId}
              title={title}
              imageUrl={posterUrl}
              className="rounded-[5px]"
            />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 text-body leading-tight font-extrabold break-keep wrap-anywhere md:text-heading">
              {title}
            </h1>
            <p className="text-caption text-fg-muted">
              <time dateTime={startsAt}>{formatSeoul(startsAt)}</time>
              {venueName && (
                <>
                  {' '}
                  · <span className="wrap-anywhere">{venueName}</span>
                </>
              )}
            </p>
          </div>
          <BookingProgress
            current={current}
            className="order-last w-full md:order-none md:w-auto"
          />
          <p
            aria-hidden="true"
            className="shrink-0 text-caption font-semibold text-fg-muted tabular-nums md:hidden"
          >
            {currentIndex + 1} / {steps.length} {steps[currentIndex].label}
          </p>
        </div>
      </div>
    </div>
  );
}
