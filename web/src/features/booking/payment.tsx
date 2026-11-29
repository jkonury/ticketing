'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { cx } from '@/lib/cx';
import { InlineError } from '@/components/ui/feedback';
import { call, codeOf, type Booking } from './booking-shared';
import { bookingError } from './error-messages';
import { CouponPanel } from './coupon-panel';
import type { AmountView } from './coupon-shared';

const WARNING_SECONDS = 60;

export function formatRemaining(seconds: number): string {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function Payment({
  booking,
  initialAmount = {},
  onRequested,
  onReset,
}: {
  booking: Booking;
  initialAmount?: AmountView;
  onRequested: () => void;
  onReset: () => void;
}) {
  const holdDuration =
    Date.parse(booking.expiresAt) - Date.parse(booking.serverTime);
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil(holdDuration / 1000)),
  );
  const [total] = useState(remaining);
  const [pending, setPending] = useState(false);
  const [expiredByServer, setExpiredByServer] = useState(false);
  const [notice, setNotice] = useState('');
  const [amount, setAmount] = useState(initialAmount);
  const paymentKey = useRef<string | null>(null);
  const router = useRouter();
  const onSessionExpired = useCallback(() => router.push('/login'), [router]);
  const countdownRef = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      const startedAt = performance.now();
      const timer = setInterval(() => {
        const elapsed = performance.now() - startedAt;
        const next = Math.max(0, Math.ceil((holdDuration - elapsed) / 1000));
        setRemaining(next);
        if (next === 0) clearInterval(timer);
      }, 1000);
      return () => clearInterval(timer);
    },
    [holdDuration],
  );
  const expired = expiredByServer || remaining === 0;
  const warning = !expired && remaining <= WARNING_SECONDS;
  // 60초 경고는 한 번만 알린다. 문구는 한 번 나타나면 그대로 둔다.
  const [warned, setWarned] = useState(false);
  if (warning && !warned) setWarned(true);
  const handleFailure = (error: unknown) => {
    const code = codeOf(error);
    if (code === 'SESSION_EXPIRED') onSessionExpired();
    if (code === 'BOOKING_EXPIRED') setExpiredByServer(true);
    setNotice(bookingError(code));
  };
  async function pay() {
    setPending(true);
    setNotice('');
    try {
      await call(`/api/bookings/${booking.bookingId}/payments`, 'POST', {
        idempotencyKey: (paymentKey.current ??= crypto.randomUUID()),
      });
      onRequested();
    } catch (error) {
      handleFailure(error);
    } finally {
      setPending(false);
    }
  }
  async function cancel() {
    setPending(true);
    try {
      await call(`/api/bookings/${booking.bookingId}/cancel`, 'POST');
      onReset();
    } catch (error) {
      handleFailure(error);
    } finally {
      setPending(false);
    }
  }
  const displayedRemaining = expired ? 0 : remaining;
  const percent =
    total > 0 ? Math.round((displayedRemaining / total) * 100) : 0;
  const tone = warning || expired;
  const listAmount = amount.listAmount ?? booking.totalAmount;
  return (
    <Card padding="lg" className="grid gap-5">
      <h2 className="text-heading font-bold text-fg">결제</h2>
      <section
        ref={countdownRef}
        aria-label="남은 선점 시간"
        className={cx(
          'grid gap-2 rounded-control p-4',
          tone ? 'bg-warning-soft' : 'bg-canvas',
        )}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cx(
              'text-caption',
              tone ? 'text-warning-strong' : 'text-fg-muted',
            )}
          >
            남은 시간
          </span>
          <span
            className={cx(
              'text-title font-bold tabular-nums',
              tone ? 'text-warning-strong' : 'text-fg',
            )}
          >
            {formatRemaining(displayedRemaining)}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="남은 선점 시간"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={displayedRemaining}
          aria-valuetext={formatRemaining(displayedRemaining)}
          className="h-2 overflow-hidden rounded-pill bg-line"
        >
          <div
            className={cx(
              'h-full rounded-pill transition-[width] duration-1000 ease-linear motion-reduce:transition-none',
              tone ? 'bg-warning' : 'bg-brand',
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
        {warned && !expired && (
          <p role="status" className="text-caption text-warning-strong">
            선점 시간이 1분 남았어요. 서둘러 결제해 주세요.
          </p>
        )}
      </section>
      <section aria-label="선택한 좌석" className="grid gap-2">
        <h3 className="text-body font-semibold text-fg">선택한 좌석</h3>
        <ul className="flex flex-wrap gap-2">
          {booking.seats.map((seat) => (
            <li
              key={seat.seatId}
              className="rounded-pill bg-canvas px-3 py-1 text-caption text-fg"
            >
              {seat.label}
            </li>
          ))}
        </ul>
      </section>
      <CouponPanel
        bookingId={booking.bookingId}
        amount={amount}
        onAmount={setAmount}
        onSessionExpired={onSessionExpired}
        disabled={pending || expired}
      />
      <div className="flex items-baseline justify-between gap-2 border-t border-line pt-4">
        <span className="text-body text-fg-muted">결제 금액</span>
        <span className="flex flex-wrap items-baseline justify-end gap-x-2">
          {amount.payableAmount !== undefined &&
            amount.payableAmount !== listAmount && (
              <span className="text-caption text-fg-muted line-through">
                {listAmount.toLocaleString('ko-KR')}원
              </span>
            )}
          <strong
            data-testid="payable-amount"
            className="text-title font-bold text-brand"
          >
            {(amount.payableAmount ?? booking.totalAmount).toLocaleString(
              'ko-KR',
            )}
            원
          </strong>
        </span>
      </div>
      {notice && (
        <InlineError role="alert">
          <span>
            {notice}{' '}
            <Link href="/my" className="underline">
              마이페이지
            </Link>
          </span>
        </InlineError>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => void cancel()}
        >
          취소
        </Button>
        <Button
          className="sm:flex-1"
          loading={pending}
          disabled={expired || amount.coupon?.state === 'RESERVING'}
          onClick={() => void pay()}
        >
          {pending ? '결제 중이에요…' : '결제하기'}
        </Button>
      </div>
      <Dialog
        open={expired}
        onOpenChange={(open) => {
          if (!open) onReset();
        }}
      >
        <DialogContent
          title="선점 시간이 끝났어요"
          description="좌석 선점이 풀렸어요. 좌석을 다시 선택해 주세요."
          showClose={false}
          dismissOnOutsideClick={false}
          footer={
            <DialogClose asChild>
              <Button>좌석 다시 선택하기</Button>
            </DialogClose>
          }
        />
      </Dialog>
    </Card>
  );
}
