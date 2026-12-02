'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Page } from '@/components/layout/page';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { canResumePayment } from '@/lib/payment-resume';
import type { Booking, Schedule } from './booking-shared';
import type { AmountView } from './coupon-shared';
import { BookingDone } from './booking-done';
import { FlowHeader } from './booking-progress';
import { Payment } from './payment';
import { PaymentProcessing, type PaymentResult } from './payment-processing';

export function PaymentScreen({
  booking,
  initialAmount,
  schedule,
}: {
  booking: Booking & { status: string; paymentRequestedAt: string | null };
  initialAmount: AmountView;
  schedule: Schedule;
}) {
  const router = useRouter();
  const [requested, setRequested] = useState(false);
  const [result, setResult] = useState<PaymentResult | null>(null);
  const backToSeats = useCallback(
    () => router.replace(`/booking/${schedule.id}`),
    [router, schedule.id],
  );

  const status = result?.status ?? booking.status;
  if (status === 'CONFIRMED') {
    return (
      <Page>
        <BookingDone
          booking={booking}
          schedule={schedule}
          payableAmount={
            result?.payableAmount ??
            initialAmount.payableAmount ??
            booking.totalAmount
          }
        />
      </Page>
    );
  }

  const processing =
    status === 'PENDING' && (requested || booking.paymentRequestedAt !== null);
  return (
    <>
      <FlowHeader
        title={schedule.performanceTitle}
        startsAt={schedule.startsAt}
        venueName={schedule.performance?.venueName}
        performanceId={schedule.performance?.id ?? schedule.id}
        posterUrl={schedule.performance?.posterUrl}
        current="payment"
      />
      <Page>
        {processing ? (
          <PaymentProcessing
            bookingId={booking.bookingId}
            onResult={setResult}
          />
        ) : canResumePayment({ ...booking, status }, booking.serverTime) ? (
          <Payment
            booking={booking}
            initialAmount={initialAmount}
            onRequested={() => setRequested(true)}
            onReset={backToSeats}
          />
        ) : (
          <Card padding="lg" className="grid justify-items-start gap-4">
            <h2 className="text-heading font-bold">결제할 수 없어요</h2>
            <p className="text-fg-muted">
              {result
                ? '결제에 실패했거나 예매 시간이 지났어요. 마이페이지에서 예매 상태를 확인해 주세요.'
                : '좌석 선점 시간이 끝났거나 취소된 예매예요.'}
            </p>
            <Link href="/my" className={buttonClassName()}>
              마이페이지
            </Link>
          </Card>
        )}
      </Page>
    </>
  );
}
