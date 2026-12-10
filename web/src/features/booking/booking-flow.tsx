'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Page } from '@/components/layout/page';
import { bffFetch } from '@/features/bff/client';
import {
  type Admission,
  type AdmissionResetReason,
  type Schedule,
  type Seat,
} from './booking-shared';
import { FlowHeader } from './booking-progress';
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
        // cacheComponents는 떠난 화면을 Activity로 숨겨 상태를 보존한다. 숨길 때 대기열에서
        // 나가므로 입장과 좌석 선택 상태도 버려야 돌아왔을 때 대기열부터 다시 시작한다.
        setAdmission(undefined);
        const timer = setTimeout(() => {
          void bffFetch(`/api/queues/${scheduleId}/entries/me`, 'DELETE').catch(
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
    <>
      <FlowHeader
        title={schedule.performanceTitle}
        startsAt={schedule.startsAt}
        venueName={schedule.performance?.venueName}
        performanceId={schedule.performance?.id ?? schedule.id}
        posterUrl={schedule.performance?.posterUrl}
        current={admission === undefined ? 'queue' : 'seats'}
      />
      <Page
        ref={bookingPageRef}
        width={admission === undefined ? 'page' : 'seats'}
      >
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
            schedule={schedule}
            onAdmitted={setAdmission}
            returnReason={queueReturn?.reason}
          />
        )}
      </Page>
    </>
  );
}
