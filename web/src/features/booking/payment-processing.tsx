'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { Card } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/feedback';
import { buttonClassName } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { bffErrorCode } from '@/features/bff/client';
import { useBffCall } from '@/features/bff/use-bff-call';
import { POLL_INTERVAL_MS } from './coupon-shared';

const paymentResultSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED']),
  payableAmount: z.number().optional(),
});
export type PaymentResult = z.infer<typeof paymentResultSchema>;

const MAX_ATTEMPTS = 30;

export function PaymentProcessing({
  bookingId,
  onResult,
}: {
  bookingId: number;
  onResult: (result: PaymentResult) => void;
}) {
  const call = useBffCall();
  const [waiting, setWaiting] = useState(true);
  const pollingRef = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      let active = true;
      let timer: ReturnType<typeof setTimeout>;
      async function poll(attempt: number) {
        try {
          const result = paymentResultSchema.parse(
            await call(`/api/bookings/${bookingId}`, 'GET'),
          );
          if (!active) return;
          if (result.status !== 'PENDING') {
            onResult(result);
            return;
          }
        } catch (error) {
          if (!active) return;
          // 세션 만료는 useBffCall이 로그인 화면으로 보냈으니 조회를 멈춘다.
          if (bffErrorCode(error) === 'SESSION_EXPIRED') return;
        }

        if (attempt < MAX_ATTEMPTS) {
          timer = setTimeout(() => void poll(attempt + 1), POLL_INTERVAL_MS);
        } else {
          setWaiting(false);
        }
      }

      timer = setTimeout(() => void poll(1), POLL_INTERVAL_MS);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    },
    [bookingId, call, onResult],
  );

  return (
    <Card ref={pollingRef} padding="lg" className="grid gap-4">
      {waiting ? (
        <LoadingState label="결제를 처리하고 있어요" />
      ) : (
        <p role="status">
          결제가 늦어지고 있어요. 마이페이지에서 결제 결과를 확인해 주세요.
        </p>
      )}
      <Link
        href="/my"
        className={cx(
          buttonClassName({ variant: 'secondary' }),
          'justify-self-start',
        )}
      >
        마이페이지
      </Link>
    </Card>
  );
}
