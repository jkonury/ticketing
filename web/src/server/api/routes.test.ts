import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bookingAmountSchema,
  MAX_SEATS_PER_BOOKING,
} from '@/lib/booking-contract';
import { ApiError } from '@/lib/problem';
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { GET as bookingGet } from '@/app/api/bookings/[id]/route';
import {
  createGatewayClient,
  gateway,
  SessionExpiredError,
} from './gateway-client';
import { createSseTicket } from './member';
import { POST as ticketPost } from '@/app/api/streams/tickets/route';
import { POST as claimPost } from '@/app/api/coupons/[definitionId]/claims/route';
import {
  PUT as couponPut,
  DELETE as couponDelete,
} from '@/app/api/bookings/[id]/coupon/route';
import { applyBookingCoupon, claimCoupon, removeBookingCoupon } from './coupon';
import { POST as bookingPost } from '@/app/api/bookings/route';
import { POST as cancelPost } from '@/app/api/bookings/[id]/cancel/route';
import { POST as paymentPost } from '@/app/api/bookings/[id]/payments/route';
import { POST as posterUploadPost } from '@/app/api/poster-uploads/route';
import { POST as queueEnterPost } from '@/app/api/queues/[scheduleId]/entries/route';
import { DELETE as queueLeaveDelete } from '@/app/api/queues/[scheduleId]/entries/me/route';
vi.mock('./gateway-client', async (original) => {
  const actual = await original<typeof import('./gateway-client')>();
  return { ...actual, gateway: { call: vi.fn() } };
});
vi.mock('./coupon', () => ({
  claimCoupon: vi.fn(),
  applyBookingCoupon: vi.fn(),
  removeBookingCoupon: vi.fn(),
}));
vi.mock('./member', () => ({ createSseTicket: vi.fn() }));
function request(
  path: string,
  body: unknown,
  origin = 'http://localhost:13000',
) {
  return new Request(`http://localhost:13000${path}`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createSseTicket).mockResolvedValue({
    ticket: 'ticket',
    expiresAt: '2026-01-01',
  });
});
describe('브라우저 API', () => {
  it('예매 상세는 회차 ID와 결제 요청 시각을 전달한다', async () => {
    const paymentRequestedAt = '2026-01-01T00:00:00Z';
    vi.mocked(gateway.call).mockResolvedValue({
      bookingId: 7,
      scheduleId: 5,
      status: 'PENDING',
      paymentRequestedAt,
      expiresAt: '2026-01-01T00:05:00Z',
      listAmount: 10000,
      discountAmount: 0,
      payableAmount: 10000,
    });

    const response = await bookingGet(
      new Request('http://localhost:13000/api/bookings/7'),
      { params: Promise.resolve({ id: '7' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      scheduleId: 5,
      paymentRequestedAt,
    });
  });

  it('조회할 수 없는 예매는 결제 페이지와 BFF 상세에서 404로 응답한다', async () => {
    vi.mocked(gateway.call).mockRejectedValue(
      new ApiError(404, 'BOOKING_NOT_FOUND'),
    );
    const request = new NextRequest(
      'http://localhost:13000/bookings/7/payment',
      {
        headers: { cookie: 'ticketing_session=session-id' },
      },
    );

    expect((await proxy(request)).status).toBe(404);
    const response = await bookingGet(
      new Request('http://localhost:13000/api/bookings/7'),
      { params: Promise.resolve({ id: '7' }) },
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });
  });

  it('다른 Origin의 변경 요청을 거부한다', async () => {
    const response = await bookingPost(
      request('/api/bookings', {}, 'https://evil.test'),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      status: 403,
      code: 'CSRF_REJECTED',
    });
  });
  it('티켓 응답은 필요한 값만 담고 좌석에만 마지막 ID를 붙인다', async () => {
    for (const kind of ['queue', 'seats']) {
      const response = await ticketPost(
        request('/api/streams/tickets', {
          kind,
          scheduleId: 1,
          lastEventId: '1-0',
        }),
      );
      const data = await response.json();
      expect(Object.keys(data).sort()).toEqual(['expiresAt', 'url']);
      const url = new URL(data.url);
      expect(url.searchParams.get('ticket')).toBe('ticket');
      expect(url.searchParams.get('lastEventId')).toBe(
        kind === 'seats' ? '1-0' : null,
      );
    }
  });
  it('예매 키와 입장 토큰을 헤더 옵션으로 전달한다', async () => {
    vi.mocked(gateway.call).mockResolvedValue({
      bookingId: 1,
      status: 'PENDING',
      totalAmount: 1,
      expiresAt: 'now',
      seats: [],
    });
    const response = await bookingPost(
      request('/api/bookings', {
        scheduleId: 1,
        seatIds: [2],
        admissionToken: 'admission',
        idempotencyKey: 'key',
      }),
    );
    expect(response.status).toBe(200);
    expect(gateway.call).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: { admissionToken: 'admission', idempotencyKey: 'key' },
        body: { scheduleId: 1, seatIds: [2] },
      }),
    );
  });
  it('입장 토큰 없이 예매를 생성할 때 Gateway에 토큰 헤더를 보내지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        {
          bookingId: 1,
          status: 'PENDING',
          totalAmount: 1,
          expiresAt: '2026-12-01T00:00:00Z',
          seats: [],
        },
        { status: 201 },
      ),
    );
    const client = createGatewayClient({
      fetch: fetcher,
      baseUrl: 'http://gateway.test',
      clock: () => 0,
      sessionId: async () => 'session',
      sessions: {
        get: async () => ({
          memberId: 1,
          name: '예매자',
          role: 'USER',
          accessToken: 'access',
          refreshToken: 'refresh',
          accessExpiresAt: 60000,
        }),
        create: vi.fn(),
        update: vi.fn(),
        destroy: vi.fn(),
        tryLock: vi.fn(),
        unlock: vi.fn(),
      },
    });
    vi.mocked(gateway.call).mockImplementation(client.call);

    const result = await bookingPost(
      request('/api/bookings', {
        scheduleId: 1,
        seatIds: [2],
        idempotencyKey: 'key',
      }),
    );

    expect(result.status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const outgoing = new Headers(fetcher.mock.calls[0][1]?.headers);
    expect(outgoing.has('X-Admission-Token')).toBe(false);
    expect(outgoing.get('Idempotency-Key')).toBe('key');
  });
  it('백엔드 detail을 노출하지 않고 좌석 충돌 ID만 전달한다', async () => {
    vi.mocked(gateway.call).mockRejectedValue(
      new ApiError(409, 'SEAT_ALREADY_HELD', 'secret', [2]),
    );
    const response = await bookingPost(
      request('/api/bookings', {
        scheduleId: 1,
        seatIds: [2],
        admissionToken: 'admission',
        idempotencyKey: 'key',
      }),
    );
    expect(await response.json()).toEqual({
      status: 409,
      code: 'SEAT_ALREADY_HELD',
      seatIds: [2],
    });
  });
});

describe('쿠폰 BFF API', () => {
  const evil = {
    origin: 'https://evil.test',
    'content-type': 'application/json',
  };
  it('다른 Origin의 쿠폰 변경 요청을 거부한다', async () => {
    const id = { params: Promise.resolve({ id: '1' }) };
    const claim = await claimPost(
      new Request('http://localhost:13000/api/coupons/1/claims', {
        method: 'POST',
        headers: evil,
      }),
      { params: Promise.resolve({ definitionId: '1' }) },
    );
    const put = await couponPut(
      new Request('http://localhost:13000/api/bookings/1/coupon', {
        method: 'PUT',
        headers: evil,
        body: JSON.stringify({ issuedCouponId: 1 }),
      }),
      id,
    );
    const del = await couponDelete(
      new Request('http://localhost:13000/api/bookings/1/coupon', {
        method: 'DELETE',
        headers: evil,
      }),
      id,
    );
    expect([claim.status, put.status, del.status]).toEqual([403, 403, 403]);
  });
  it('쿠폰 적용 본문을 검증한다', async () => {
    const response = await couponPut(
      new Request('http://localhost:13000/api/bookings/1/coupon', {
        method: 'PUT',
        headers: {
          origin: 'http://localhost:13000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ issuedCouponId: 'x' }),
      }),
      { params: Promise.resolve({ id: '1' }) },
    );
    expect(response.status).toBe(400);
    expect(applyBookingCoupon).not.toHaveBeenCalled();
  });
});

describe('예매 금액 응답 형식', () => {
  const detail = {
    bookingId: 7,
    scheduleId: 5,
    status: 'PENDING',
    paymentRequestedAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    expiresAt: '2026-01-01T00:05:00Z',
    startsAt: '2026-02-01T00:00:00Z',
    performanceTitle: '공연',
    totalAmount: 10000,
    listAmount: 10000,
    discountAmount: 1000,
    payableAmount: 9000,
    seats: [{ seatId: 1, label: 'A 1-1', price: 10000 }],
    coupon: {
      issuedCouponId: 2,
      state: 'RESERVED' as const,
      discountAmount: 1000,
    },
  };
  const amountKeys = [
    'coupon',
    'discountAmount',
    'listAmount',
    'payableAmount',
    'status',
  ];
  const id = { params: Promise.resolve({ id: '7' }) };
  const sameOrigin = {
    origin: 'http://localhost:13000',
    'content-type': 'application/json',
  };
  function get() {
    return bookingGet(new Request('http://localhost:13000/api/bookings/7'), id);
  }
  function put() {
    return couponPut(
      new Request('http://localhost:13000/api/bookings/7/coupon', {
        method: 'PUT',
        headers: sameOrigin,
        body: JSON.stringify({ issuedCouponId: 2 }),
      }),
      id,
    );
  }
  function del() {
    return couponDelete(
      new Request('http://localhost:13000/api/bookings/7/coupon', {
        method: 'DELETE',
        headers: sameOrigin,
      }),
      id,
    );
  }

  it('예매 상세는 금액 형식에 회차, 결제 요청 시각, 만료 시각을 더해 응답한다', async () => {
    vi.mocked(gateway.call).mockResolvedValue(detail);

    const body = await (await get()).json();

    expect(Object.keys(body).sort()).toEqual(
      [
        ...amountKeys,
        'bookingId',
        'expiresAt',
        'paymentRequestedAt',
        'scheduleId',
      ].sort(),
    );
    expect(bookingAmountSchema.parse(body)).toMatchObject({
      status: 'PENDING',
      listAmount: 10000,
      discountAmount: 1000,
      payableAmount: 9000,
    });
  });

  it('쿠폰 적용과 해제는 백엔드 원본 대신 같은 금액 형식만 응답한다', async () => {
    vi.mocked(gateway.call).mockResolvedValue(detail);
    const detailBody = await (await get()).json();
    vi.mocked(applyBookingCoupon).mockResolvedValue(detail);
    vi.mocked(removeBookingCoupon).mockResolvedValue({
      ...detail,
      discountAmount: 0,
      payableAmount: 10000,
      coupon: null,
    });

    const applied = await (await put()).json();
    const removed = await (await del()).json();

    expect(Object.keys(applied).sort()).toEqual(amountKeys);
    expect(Object.keys(removed).sort()).toEqual(amountKeys);
    expect(applied).not.toHaveProperty('seats');
    expect(removed).not.toHaveProperty('performanceTitle');
    expect(applied).toEqual(bookingAmountSchema.parse(applied));
    expect(applied).toMatchObject({
      status: detailBody.status,
      listAmount: detailBody.listAmount,
      discountAmount: detailBody.discountAmount,
      payableAmount: detailBody.payableAmount,
      coupon: detailBody.coupon,
    });
    expect(removed).toMatchObject({ payableAmount: 10000, coupon: null });
  });

  it('쿠폰이 없는 예매는 coupon을 null로 응답한다', async () => {
    const withoutCoupon = { ...detail, coupon: undefined };
    vi.mocked(gateway.call).mockResolvedValue(withoutCoupon);
    vi.mocked(applyBookingCoupon).mockResolvedValue(withoutCoupon);

    expect((await (await get()).json()).coupon).toBeNull();
    expect((await (await put()).json()).coupon).toBeNull();
  });

  it('좌석 수가 한도를 넘는 예매 요청은 백엔드에 보내지 않고 400으로 응답한다', async () => {
    const response = await bookingPost(
      request('/api/bookings', {
        scheduleId: 1,
        seatIds: Array.from(
          { length: MAX_SEATS_PER_BOOKING + 1 },
          (_, index) => index + 1,
        ),
        idempotencyKey: 'key',
      }),
    );

    expect(response.status).toBe(400);
    expect(gateway.call).not.toHaveBeenCalled();
  });

  it('좌석 수가 한도와 같은 예매 요청은 받아들인다', async () => {
    vi.mocked(gateway.call).mockResolvedValue({
      bookingId: 1,
      status: 'PENDING',
      totalAmount: 1,
      expiresAt: '2026-01-01T00:05:00Z',
      seats: [],
    });
    const response = await bookingPost(
      request('/api/bookings', {
        scheduleId: 1,
        seatIds: Array.from(
          { length: MAX_SEATS_PER_BOOKING },
          (_, index) => index + 1,
        ),
        idempotencyKey: 'key',
      }),
    );

    expect(response.status).toBe(200);
  });
});

describe('변경 Route Handler 공통 보호', () => {
  type Handler = (request: Request, context: never) => Promise<Response>;
  const mutations: {
    key: string;
    handler: Handler;
    params?: Record<string, string>;
    body?: unknown;
  }[] = [
    {
      key: 'POST /api/bookings',
      handler: bookingPost,
      body: { scheduleId: 1, seatIds: [1], idempotencyKey: 'key' },
    },
    {
      key: 'POST /api/bookings/[id]/cancel',
      handler: cancelPost,
      params: { id: '1' },
    },
    {
      key: 'PUT /api/bookings/[id]/coupon',
      handler: couponPut,
      params: { id: '1' },
      body: { issuedCouponId: 2 },
    },
    {
      key: 'DELETE /api/bookings/[id]/coupon',
      handler: couponDelete,
      params: { id: '1' },
    },
    {
      key: 'POST /api/bookings/[id]/payments',
      handler: paymentPost,
      params: { id: '1' },
      body: { idempotencyKey: 'key' },
    },
    {
      key: 'POST /api/coupons/[definitionId]/claims',
      handler: claimPost,
      params: { definitionId: '1' },
    },
    {
      key: 'POST /api/poster-uploads',
      handler: posterUploadPost,
      body: { performanceId: 1, contentType: 'image/png' },
    },
    {
      key: 'POST /api/queues/[scheduleId]/entries',
      handler: queueEnterPost,
      params: { scheduleId: '1' },
    },
    {
      key: 'DELETE /api/queues/[scheduleId]/entries/me',
      handler: queueLeaveDelete,
      params: { scheduleId: '1' },
    },
    {
      key: 'POST /api/streams/tickets',
      handler: ticketPost,
      body: { kind: 'queue', scheduleId: 1 },
    },
  ];
  const method = (key: string) => key.split(' ')[0];

  function call(
    entry: (typeof mutations)[number],
    origin: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (origin) headers.origin = origin;
    return entry.handler(
      new Request('http://localhost:13000/api/x', {
        method: method(entry.key),
        headers,
        ...(entry.body === undefined
          ? {}
          : { body: JSON.stringify(entry.body) }),
      }),
      { params: Promise.resolve(entry.params ?? {}) } as never,
    );
  }

  it.each(mutations)(
    '$key는 다른 Origin이면 백엔드를 부르지 않고 403으로 거부한다',
    async (entry) => {
      const response = await call(entry, 'https://evil.test');

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        status: 403,
        code: 'CSRF_REJECTED',
      });
      expect(gateway.call).not.toHaveBeenCalled();
      expect(claimCoupon).not.toHaveBeenCalled();
      expect(applyBookingCoupon).not.toHaveBeenCalled();
      expect(removeBookingCoupon).not.toHaveBeenCalled();
      expect(createSseTicket).not.toHaveBeenCalled();
    },
  );

  it.each(mutations)(
    '$key는 세션이 없으면 SESSION_EXPIRED 401로 응답한다',
    async (entry) => {
      const expired = new SessionExpiredError();
      vi.mocked(gateway.call).mockRejectedValue(expired);
      vi.mocked(claimCoupon).mockRejectedValue(expired);
      vi.mocked(applyBookingCoupon).mockRejectedValue(expired);
      vi.mocked(removeBookingCoupon).mockRejectedValue(expired);
      vi.mocked(createSseTicket).mockRejectedValue(expired);

      const response = await call(entry, 'http://localhost:13000');

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        status: 401,
        code: 'SESSION_EXPIRED',
      });
    },
  );

  it('app/api의 모든 변경 Route Handler가 위 표에 있다', async () => {
    const root = `${resolve(process.cwd(), 'src/app/api')}/`;
    const found: string[] = [];
    for (const file of readdirSync(root, {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (!file.endsWith('route.ts')) continue;
      const routeModule = (await import(
        /* @vite-ignore */ `${root}${file}`
      )) as Record<string, unknown>;
      for (const name of ['POST', 'PUT', 'PATCH', 'DELETE'])
        if (typeof routeModule[name] === 'function')
          found.push(`${name} /api/${file.replace(/\/?route\.ts$/, '')}`);
    }

    expect(found.sort()).toEqual(mutations.map(({ key }) => key).sort());
  });
});
