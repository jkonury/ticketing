import 'server-only';
// 핵심: 예매 목록. 부가: 결제 상태.
import { getBookings } from '@/server/api/booking';
import { getPayments } from '@/server/api/payment';
import { listMyCoupons } from '@/server/api/coupon';
import { myTabs, type MyTab } from '@/lib/my-tabs';
import { optional } from './section';
export async function getMyPage(cursor?: number, tab: MyTab = 'upcoming') {
  const view = myTabs.find((item) => item.id === tab)?.view;
  const [page, coupons] = await Promise.all([
    getBookings({ cursor, size: 6, view }),
    optional(listMyCoupons(2000)),
  ]);
  const payments = await optional(
    page.items.length
      ? getPayments(page.items.map((item) => item.bookingId))
      : Promise.resolve([]),
  );
  return {
    tab,
    couponsStatus: coupons.status,
    coupons: coupons.status === 'ok' ? coupons.data : [],
    nextCursor: page.nextCursor ?? null,
    paymentsStatus: payments.status,
    serverTime: new Date().toISOString(),
    bookings: page.items.map((item) => ({
      id: item.bookingId,
      performanceId: item.performanceId,
      title: item.performanceTitle,
      status: item.status,
      startsAt: item.startsAt,
      seatCount: item.seatCount,
      amount: item.totalAmount,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      paymentRequestedAt: item.paymentRequestedAt ?? null,
      payment:
        payments.status === 'ok'
          ? (payments.data.find(
              (payment) => payment.bookingId === item.bookingId,
            ) ?? null)
          : null,
    })),
  };
}
export type MyPageView = Awaited<ReturnType<typeof getMyPage>>;
