'use client';

import { useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  EmptyState,
  ErrorState,
  InlineError,
  Skeleton,
} from '@/components/ui/feedback';
import {
  bookingAmountSchema,
  type BookingAmount,
} from '@/lib/booking-contract';
import { cx } from '@/lib/cx';
import { bffErrorCode } from '@/features/bff/client';
import { useBffCall } from '@/features/bff/use-bff-call';
import { couponError, couponRejectReason } from './error-messages';
import {
  myCouponsSchema,
  POLL_INTERVAL_MS,
  POLL_MAX_ATTEMPTS,
  type MyCoupon,
} from './coupon-shared';
import { formatWon } from '@/lib/money';

function CouponOption({
  name,
  label,
  checked,
  disabled,
  onSelect,
}: {
  name: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={cx(
        'relative flex min-h-11 items-center gap-3 rounded-control border px-4 py-2 text-body has-focus-visible:outline-3 has-focus-visible:outline-brand',
        checked ? 'border-brand bg-brand-soft font-semibold' : 'border-line',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="peer absolute -inset-px m-0 size-[calc(100%+2px)] cursor-[inherit] opacity-0"
      />
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-full border-2 border-line-strong peer-checked:border-[5px] peer-checked:border-brand"
      />
      <span className="min-w-0 wrap-anywhere">{label}</span>
    </label>
  );
}

export function CouponPanel({
  bookingId,
  amount,
  onAmount,
  disabled,
}: {
  bookingId: number;
  amount: BookingAmount;
  onAmount: (amount: BookingAmount) => void;
  disabled: boolean;
}) {
  const [coupons, setCoupons] = useState<MyCoupon[]>([]);
  const [picking, setPicking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [resumeReservation] = useState(amount.coupon?.state === 'RESERVING');
  const pollGeneration = useRef(0);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const couponLoad = useRef<AbortController | null>(null);
  const call = useBffCall();
  const loadCoupons = useCallback(
    async (signal: AbortSignal) => {
      if (signal.aborted) return;
      try {
        const data = await call('/api/me/coupons', 'GET');
        if (signal.aborted) return;
        const now = Date.now();
        setCoupons(
          myCouponsSchema
            .parse(data)
            .filter(
              (coupon) =>
                coupon.status === 'ISSUED' &&
                Date.parse(coupon.definition.validFrom) <= now &&
                now <= Date.parse(coupon.definition.validUntil),
            ),
        );
        setLoadState('ready');
      } catch {
        if (!signal.aborted) setLoadState('error');
      }
    },
    [call],
  );
  const fail = useCallback((error: unknown) => {
    setMessage(couponError(bffErrorCode(error)));
  }, []);
  const pollResult = useCallback(
    async (generation: number) => {
      try {
        for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
          if (pollGeneration.current !== generation) return;
          const next = bookingAmountSchema.parse(
            await call(`/api/bookings/${bookingId}`, 'GET'),
          );
          if (pollGeneration.current !== generation) return;
          onAmount(next);
          if (next.coupon?.state !== 'RESERVING') return;
        }
        setMessage(
          '쿠폰 적용 결과를 기다리고 있어요. 쿠폰을 해제하고 정가로 결제할 수 있어요.',
        );
      } catch (error) {
        if (pollGeneration.current === generation) fail(error);
      }
    },
    [bookingId, call, fail, onAmount],
  );
  const couponPanelRef = useCallback(
    (element: HTMLFieldSetElement | null) => {
      if (!element) return;
      const controller = new AbortController();
      couponLoad.current = controller;
      queueMicrotask(() => void loadCoupons(controller.signal));
      if (resumeReservation) void pollResult(++pollGeneration.current);
      return () => {
        controller.abort();
        pollGeneration.current++;
      };
    },
    [loadCoupons, pollResult, resumeReservation],
  );
  async function apply(issuedCouponId: number) {
    setPicking(issuedCouponId);
    setBusy(true);
    setMessage('');
    try {
      const next = bookingAmountSchema.parse(
        await call(`/api/bookings/${bookingId}/coupon`, 'PUT', {
          issuedCouponId,
        }),
      );
      onAmount(next);
      if (next.coupon?.state === 'RESERVING') {
        void pollResult(++pollGeneration.current);
      }
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
      setPicking(null);
    }
  }
  async function remove() {
    setPicking(0);
    setBusy(true);
    setMessage('');
    try {
      const next = bookingAmountSchema.parse(
        await call(`/api/bookings/${bookingId}/coupon`, 'DELETE'),
      );
      pollGeneration.current++;
      onAmount(next);
      setMessage('');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
      setPicking(null);
    }
  }
  const coupon = amount.coupon;
  const locked = disabled || busy;
  const applyLocked = locked || coupon?.state === 'RESERVING';
  // 선택 표시는 서버 응답을 따른다. 요청 중에만 누른 항목을 먼저 보여 주고,
  // 실패하면 picking이 비워져 이전 선택으로 돌아간다.
  const active = coupon && coupon.state !== 'REJECTED' ? coupon : null;
  const checkedId = picking ?? active?.issuedCouponId ?? 0;
  const options = [
    ...coupons.map((item) => ({ id: item.id, name: item.definition.name })),
    ...(active && !coupons.some((item) => item.id === active.issuedCouponId)
      ? [{ id: active.issuedCouponId, name: '적용된 쿠폰' }]
      : []),
  ];
  const groupName = `coupon-${bookingId}`;
  return (
    <fieldset
      ref={couponPanelRef}
      className="grid min-w-0 gap-3 rounded-control border border-line p-4"
    >
      <legend className="px-1 text-body font-semibold text-fg">쿠폰</legend>
      {coupon?.state === 'RESERVING' && <p>쿠폰을 적용하고 있어요.</p>}
      {coupon?.state === 'RESERVED' && (
        <p>쿠폰 적용됨: -{formatWon(coupon.discountAmount ?? 0)}</p>
      )}
      {coupon?.state === 'REJECTED' && (
        <InlineError role="alert">
          쿠폰을 적용하지 못했어요. {couponRejectReason(coupon.rejectReason)}{' '}
          정가로 결제할 수 있어요.
        </InlineError>
      )}
      {loadState === 'loading' ? (
        <div role="status" aria-label="쿠폰을 불러오는 중이에요">
          <Skeleton className="h-11 w-full" />
        </div>
      ) : loadState === 'error' ? (
        <ErrorState
          className="py-6"
          title="쿠폰을 불러오지 못했어요"
          description="쿠폰 없이도 결제할 수 있어요. 쿠폰을 쓰려면 다시 시도해 주세요."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setLoadState('loading');
                if (couponLoad.current)
                  void loadCoupons(couponLoad.current.signal);
              }}
            >
              다시 시도
            </Button>
          }
        />
      ) : options.length > 0 ? (
        <div role="radiogroup" aria-label="쿠폰 선택" className="grid gap-2">
          <CouponOption
            name={groupName}
            label="쿠폰 사용 안 함"
            checked={checkedId === 0}
            disabled={locked}
            onSelect={() => void remove()}
          />
          {options.map((item) => (
            <CouponOption
              key={item.id}
              name={groupName}
              label={item.name}
              checked={checkedId === item.id}
              disabled={applyLocked}
              onSelect={() => void apply(item.id)}
            />
          ))}
        </div>
      ) : !coupon || coupon.state === 'REJECTED' ? (
        <EmptyState
          className="py-6"
          title="사용할 수 있는 쿠폰이 없어요"
          description="정가로 결제할 수 있어요."
        />
      ) : null}
      {message && <InlineError role="alert">{message}</InlineError>}
    </fieldset>
  );
}
