import { NextResponse, type NextRequest } from 'next/server';
import { ApiError } from '@/lib/problem';
import { getBooking } from '@/server/api/booking';
import { SessionExpiredError } from '@/server/api/gateway-client';
import { positiveId } from '@/server/api/route-utils';

function loginRedirect(request: NextRequest) {
  const login = new URL('/login', request.url);
  login.searchParams.set(
    'next',
    request.nextUrl.pathname + request.nextUrl.search,
  );
  return NextResponse.redirect(login);
}

function bookingNotFound() {
  return new NextResponse('예매를 찾을 수 없어요.', {
    status: 404,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function proxy(request: NextRequest) {
  if (!request.cookies.has('ticketing_session')) return loginRedirect(request);

  const payment = /^\/bookings\/([^/]+)\/payment\/?$/.exec(
    request.nextUrl.pathname,
  );
  if (payment) {
    const id = positiveId.safeParse(payment[1]);
    if (!id.success) return bookingNotFound();

    // Cache Components가 HTML을 보내기 전에 코어의 소유자 조회로 404를 확인한다.
    try {
      await getBooking(id.data);
    } catch (error) {
      if (error instanceof SessionExpiredError) return loginRedirect(request);
      if (error instanceof ApiError && error.status === 404)
        return bookingNotFound();
      // 화면에서 일반 조회 오류를 처리한다.
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/my/:path*',
    '/organizer/:path*',
    '/booking/:path*',
    '/bookings/:id/payment',
    '/admin/:path*',
    '/coupons/:path*',
  ],
};
