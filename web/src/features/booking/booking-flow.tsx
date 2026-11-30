'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Page, PageHeader } from '@/components/layout/page';
import { formatSeoul } from '@/lib/datetime';
import {
  call,
  type Admission,
  type AdmissionResetReason,
  type Schedule,
  type Seat,
} from './booking-shared';
import { BookingProgress } from './booking-progress';
import { Queue } from './queue';
import { Seats } from './seats';

export type { Seat } from './booking-shared';

export function BookingFlow({
  schedule,
  seats,
}: {
  schedule: Schedule;
  seats: Seat[];
}) {
  const [admission, setAdmission] = useState<Admission | null | undefined>(
    undefined,
  );
  const router = useRouter();
  const [queueReturn, setQueueReturn] = useState<{
    version: number;
    reason: AdmissionResetReason;
  }>();
  const pendingLeave = useRef<{
    scheduleId: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const scheduleId = schedule.id;
  const bookingPageRef = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      // 개발 모드에서 같은 회차의 효과가 즉시 다시 실행되면 이탈을 취소한다.
      if (pendingLeave.current?.scheduleId === scheduleId) {
        clearTimeout(pendingLeave.current.timer);
        pendingLeave.current = null;
      }
      return () => {
        const timer = setTimeout(() => {
          void call(`/api/queues/${scheduleId}/entries/me`, 'DELETE').catch(
            () => {},
          );
        }, 0);
        pendingLeave.current = { scheduleId, timer };
      };
    },
    [scheduleId],
  );
  const reset = (reason: AdmissionResetReason) => {
    setAdmission(undefined);
    setQueueReturn((previous) => ({
      version: (previous?.version ?? 0) + 1,
      reason,
    }));
  };
  return (
    <Page
      ref={bookingPageRef}
      width={admission === undefined ? 'page' : 'seats'}
    >
      <PageHeader
        title={schedule.performanceTitle}
        description={
          <>
            <time dateTime={schedule.startsAt}>
              {formatSeoul(schedule.startsAt)}
            </time>
            {schedule.performance?.venueName && (
              <>
                {' '}
                ·{' '}
                <span className="wrap-anywhere">
                  {schedule.performance.venueName}
                </span>
              </>
            )}
          </>
        }
      />
      <BookingProgress
        current={admission === undefined ? 'queue' : 'seats'}
        className="mb-6"
      />
      {admission !== undefined ? (
        <Seats
          schedule={schedule}
          seats={seats}
          admission={admission}
          onBooking={(id) => router.push(`/bookings/${id}/payment`)}
          onReset={reset}
        />
      ) : (
        <Queue
          key={queueReturn?.version ?? 0}
          scheduleId={schedule.id}
          onAdmitted={setAdmission}
          returnReason={queueReturn?.reason}
        />
      )}
    </Page>
  );
}
