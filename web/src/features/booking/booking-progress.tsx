import { Check } from 'lucide-react';
import { cx } from '@/lib/cx';

const steps = [
  { id: 'queue', label: '대기열' },
  { id: 'seats', label: '좌석 선택' },
  { id: 'payment', label: '결제' },
  { id: 'done', label: '예매 완료' },
] as const;

export function BookingProgress({
  current,
  className,
}: {
  current: (typeof steps)[number]['id'];
  className?: string;
}) {
  const currentIndex = steps.findIndex((step) => step.id === current);
  return (
    <ol
      role="list"
      aria-label="예매 진행 단계"
      className={cx('grid grid-cols-4 gap-1.5 sm:gap-3', className)}
    >
      {steps.map(({ id, label }, index) => {
        const completed = index < currentIndex;
        return (
          <li
            key={id}
            aria-current={id === current ? 'step' : undefined}
            className={cx(
              'flex min-w-0 flex-col items-center justify-center gap-1 rounded-control border-t-4 px-1 py-2 text-center text-caption break-keep sm:flex-row sm:gap-2',
              completed && 'border-brand-line bg-surface font-semibold text-fg',
              id === current &&
                'border-brand bg-brand-soft font-bold text-brand-strong',
              index > currentIndex && 'border-line text-fg-muted',
            )}
          >
            {completed && (
              <Check aria-hidden="true" className="size-4 text-brand" />
            )}
            {label}
            {completed && <span className="sr-only"> 완료</span>}
          </li>
        );
      })}
    </ol>
  );
}
