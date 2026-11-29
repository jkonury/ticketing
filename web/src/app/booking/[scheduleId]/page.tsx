import { notFound } from 'next/navigation';
import { ApiError } from '@/lib/problem';
import { BookingFlow } from '@/features/booking/booking-flow';
import { getPerformance, getSchedule, getSeats } from '@/server/api/catalog';
import { optional } from '@/server/aggregate/section';
import { requireUser } from '@/server/auth/require-user';

export default async function Page({
  params,
}: {
  params: Promise<{ scheduleId: string }>;
}) {
  await requireUser();
  const { scheduleId } = await params;
  const id = Number(scheduleId);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const [schedule, seats] = await Promise.all([
    getSchedule(id),
    getSeats(id),
  ]).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const details = await optional(getPerformance(schedule.performanceId));
  const performance =
    details.status === 'ok'
      ? {
          id: details.data.id,
          venueName: details.data.venueName,
          posterUrl: details.data.posterUrl,
        }
      : undefined;
  return <BookingFlow schedule={{ ...schedule, performance }} seats={seats} />;
}
