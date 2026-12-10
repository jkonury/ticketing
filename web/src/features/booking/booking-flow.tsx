'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Page } from '@/components/layout/page';
import {
  type Admission,
  type AdmissionResetReason,
  type Schedule,
  type Seat,
} from './booking-shared';
import { FlowHeader } from './booking-progress';
import { Queue } from './queue';
import { Seats } from './seats';
import { useLeaveQueueOnHide } from './use-leave-queue-on-hide';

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
  const discardAdmission = useCallback(() => setAdmission(undefined), []);
  const bookingPageRef = useLeaveQueueOnHide(schedule.id, discardAdmission);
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
