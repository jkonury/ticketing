import { notFound } from 'next/navigation';
import { ApiError } from '@/lib/problem';
import { BookingFlow } from '@/features/booking/booking-flow';
import { getBookingPage } from '@/server/aggregate/booking-page';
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
  const view = await getBookingPage(id).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <BookingFlow {...view} />;
}
