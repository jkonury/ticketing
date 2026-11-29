import { notFound } from 'next/navigation';
import { PaymentScreen } from '@/features/booking/payment-screen';
import { ApiError } from '@/lib/problem';
import { getPaymentPage } from '@/server/aggregate/payment-page';
import { positiveId } from '@/server/api/route-utils';
import { withSessionRedirect } from '@/server/auth/require-user';

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = positiveId.safeParse((await params).id);
  if (!id.success) notFound();
  const view = await withSessionRedirect(() => getPaymentPage(id.data)).catch(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    },
  );
  return <PaymentScreen key={view.booking.bookingId} {...view} />;
}
