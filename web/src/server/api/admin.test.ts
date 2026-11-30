import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteQueueWindow,
  getQueueWindow,
  putQueueWindow,
  adminMemberPageSchema,
  auditLogPageSchema,
  cancelPerformance,
  forceCancelBooking,
  roleChangeSchema,
  getAdminBooking,
  getAdminBookingSummary,
  getAdminMemberSummary,
  getAdminPerformanceSummary,
  listAdminDailySalesStats,
  listAdminMembers,
  listAdminPerformanceSalesStats,
  listAdminSettlements,
  getAdminPayment,
  listAdminBookings,
  listAdminPerformances,
  reinstateMember,
  resumePerformance,
  suspendMember,
  suspendPerformance,
} from './admin';
import { createGatewayClient, gateway } from './gateway-client';
import {
  couponDefinitionSchema,
  couponPageSchema,
  grantResultSchema,
  issuedCouponPageSchema,
} from './admin-coupons';

describe('admin 스키마', () => {
  it('회원 목록을 파싱한다', () => {
    const parsed = adminMemberPageSchema.parse({
      items: [
        {
          id: 1,
          email: 'a@b.c',
          name: 'a',
          role: 'ADMIN',
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      nextCursor: null,
    });
    expect(parsed.items[0].role).toBe('ADMIN');
  });
  it('알 수 없는 역할을 거부한다', () => {
    expect(() =>
      roleChangeSchema.parse({ id: 1, email: 'a', name: 'a', role: 'ROOT' }),
    ).toThrow();
  });
  it('감사 로그를 파싱한다(actorId null 허용)', () => {
    const parsed = auditLogPageSchema.parse({
      items: [
        {
          id: 1,
          actorId: null,
          action: 'MEMBER_ROLE_CHANGED',
          targetType: 'MEMBER',
          targetId: '3',
          detail: { from: 'USER', to: 'ORGANIZER' },
          occurredAt: '2026-01-01T00:00:00Z',
        },
      ],
      nextCursor: 1,
    });
    expect(parsed.nextCursor).toBe(1);
  });
});

describe('쿠폰 스키마', () => {
  const definition = {
    id: 1,
    name: 'n',
    description: null,
    discountType: 'RATE',
    discountValue: 10,
    maxDiscount: 5000,
    minOrderAmount: 0,
    performanceId: null,
    validFrom: '2026-01-01T00:00:00Z',
    validUntil: '2026-02-01T00:00:00Z',
    issueMode: 'DIRECT',
    totalQuantity: null,
    status: 'ACTIVE',
    issueStartedAt: null,
  };
  it('목록과 stats를 파싱한다', () => {
    const parsed = couponPageSchema.parse({
      items: [
        {
          ...definition,
          stats: { issued: 1, reserved: 0, used: 2, revoked: 0 },
        },
      ],
      nextCursor: null,
    });
    expect(parsed.items[0].stats.used).toBe(2);
  });
  it('알 수 없는 발급 방식을 거부한다', () => {
    expect(() =>
      couponDefinitionSchema.parse({ ...definition, issueMode: 'X' }),
    ).toThrow();
  });
  it('발급 목록·지급 결과를 파싱한다', () => {
    expect(
      issuedCouponPageSchema.parse({
        items: [
          {
            id: 1,
            definitionId: 1,
            memberId: 2,
            status: 'EXPIRED',
            orderId: null,
            discountAmount: null,
            issuedAt: '2026-01-01T00:00:00Z',
            usedAt: null,
          },
        ],
        nextCursor: 3,
      }).nextCursor,
    ).toBe(3);
    expect(
      grantResultSchema.parse({ granted: [1], alreadyClaimed: [] }).granted,
    ).toEqual([1]);
  });
});

afterEach(() => vi.restoreAllMocks());

describe('관리자 API 호출', () => {
  const date = '2026-01-01T00:00:00Z';

  function stubGateway() {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = createGatewayClient({
      fetch,
      sessions: {
        get: async () => ({
          memberId: 1,
          name: '관리자',
          role: 'ADMIN',
          accessToken: 'test-token',
          refreshToken: 'unused',
          accessExpiresAt: 60000,
        }),
        create: async () => 'session',
        update: async () => {},
        destroy: async () => {},
        tryLock: async () => true,
        unlock: async () => {},
      },
      sessionId: async () => 'session',
      clock: () => 0,
      baseUrl: 'http://gateway.test',
    });
    vi.spyOn(gateway, 'call').mockImplementation(client.call);
    return fetch;
  }

  const memberSummary = { byStatus: { ACTIVE: 4, SUSPENDED: 1 } };
  const performanceSummary = {
    byStatus: { ACTIVE: 2, SUSPENDED: 1, CANCELLED: 0 },
  };
  const bookingSummary = {
    date: '2026-11-30',
    byStatus: { PENDING: 2, CONFIRMED: 4, EXPIRED: 0, CANCELLED: 1 },
  };

  it('요약과 정산 목록·합계를 파싱하고 필터를 전달한다', async () => {
    const fetch = stubGateway();
    const totals = {
      saleCount: 2,
      saleAmount: 20000,
      refundCount: 1,
      refundAmount: 5000,
      netAmount: 15000,
      feeAmount: 1500,
      payoutAmount: 13500,
    };
    const settlement = {
      items: [
        {
          ...totals,
          settlementDate: '2026-11-30',
          organizerId: 2,
          performanceId: 5,
          feeRate: 0.1,
        },
      ],
      totals,
      nextCursor: 'next',
    };
    fetch
      .mockResolvedValueOnce(Response.json(memberSummary))
      .mockResolvedValueOnce(Response.json(performanceSummary))
      .mockResolvedValueOnce(Response.json(bookingSummary))
      .mockResolvedValueOnce(Response.json(settlement))
      .mockResolvedValueOnce(Response.json({ items: [] }));

    await expect(getAdminMemberSummary()).resolves.toEqual(memberSummary);
    await expect(getAdminPerformanceSummary()).resolves.toEqual(
      performanceSummary,
    );
    await expect(getAdminBookingSummary('2026-11-30')).resolves.toEqual(
      bookingSummary,
    );
    await expect(
      listAdminSettlements({
        from: '2026-11-29',
        to: '2026-11-30',
        organizerId: 2,
        performanceId: 5,
        cursor: 'next',
        size: 1,
      }),
    ).resolves.toEqual(settlement);
    await listAdminMembers({ email: 'a@b.c', status: 'SUSPENDED', cursor: 10 });

    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(
      [
        '/api/v1/admin/members/summary',
        '/api/v1/admin/performances/summary',
        '/api/v1/admin/bookings/summary?date=2026-11-30',
        '/api/v1/admin/settlements?from=2026-11-29&to=2026-11-30&organizerId=2&performanceId=5&cursor=next&size=1',
        '/api/v1/admin/members?email=a%40b.c&status=SUSPENDED&cursor=10',
      ].map((path) => `http://gateway.test${path}`),
    );
  });

  it('판매 통계 응답을 파싱하고 공연 ID를 반복 쿼리로 보낸다', async () => {
    const fetch = stubGateway();
    const period = { from: '2026-11-01', to: '2026-11-10' };
    const totals = {
      saleCount: 2,
      seatCount: 3,
      unknownSeatSaleCount: 1,
      saleAmount: 25000,
      refundCount: 1,
      refundAmount: 5000,
      netAmount: 20000,
    };
    const daily = { items: [{ ...totals, date: period.from }] };
    const ranking = {
      items: [{ ...totals, performanceId: 5, organizerId: 2 }],
    };
    fetch
      .mockResolvedValueOnce(Response.json(daily))
      .mockResolvedValueOnce(Response.json({ ...daily, schedules: [] }))
      .mockResolvedValueOnce(Response.json(ranking))
      .mockResolvedValueOnce(Response.json({ items: [] }));

    await expect(listAdminDailySalesStats(period)).resolves.toEqual({
      ...daily,
      schedules: [],
    });
    await expect(
      listAdminDailySalesStats({ ...period, performanceId: 5 }),
    ).resolves.toEqual({
      ...daily,
      schedules: [],
    });
    await expect(
      listAdminPerformanceSalesStats({ ...period, limit: 4 }),
    ).resolves.toEqual(ranking);
    await listAdminPerformances({ ids: [5, 11], size: 2 });

    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(
      [
        '/api/v1/admin/sales-stats/daily?from=2026-11-01&to=2026-11-10',
        '/api/v1/admin/sales-stats/daily?from=2026-11-01&to=2026-11-10&performanceId=5',
        '/api/v1/admin/sales-stats/performances?from=2026-11-01&to=2026-11-10&limit=4',
        '/api/v1/admin/performances?ids=5&ids=11&size=2',
      ].map((path) => `http://gateway.test${path}`),
    );
  });

  it.each([
    [getAdminMemberSummary, memberSummary],
    [getAdminPerformanceSummary, performanceSummary],
    [() => getAdminBookingSummary(bookingSummary.date), bookingSummary],
  ])(
    '요약 응답에서 알 수 없는 상태 키를 거부한다',
    async (getSummary, body) => {
      const fetch = stubGateway();
      fetch.mockResolvedValueOnce(
        Response.json({ ...body, byStatus: { ...body.byStatus, UNKNOWN: 2 } }),
      );

      await expect(getSummary()).rejects.toMatchObject({
        status: 502,
        code: 'BAD_UPSTREAM_RESPONSE',
      });
    },
  );

  it('대기열 적용 기간을 조회·설정·해제한다', async () => {
    const fetch = stubGateway();
    const window = { startsAt: date, endsAt: '2026-01-02T00:00:00Z' };
    fetch
      .mockResolvedValueOnce(Response.json(window))
      .mockResolvedValueOnce(Response.json(window))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(getQueueWindow(9)).resolves.toEqual(window);
    await expect(putQueueWindow(9, window)).resolves.toEqual(window);
    await deleteQueueWindow(9);

    expect(
      fetch.mock.calls.map(([url, init]) => [
        new URL(String(url)).pathname,
        init?.method,
        init?.body,
      ]),
    ).toEqual([
      ['/api/v1/admin/queues/9/window', 'GET', undefined],
      ['/api/v1/admin/queues/9/window', 'PUT', JSON.stringify(window)],
      ['/api/v1/admin/queues/9/window', 'DELETE', undefined],
    ]);
    for (const [, init] of fetch.mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe(
        'Bearer test-token',
      );
      expect(init?.cache).toBe('no-store');
    }
  });

  it('기간이 없다는 404만 빈 기간으로 처리한다', async () => {
    const fetch = stubGateway();
    const problem = (status: number, code: string) =>
      Response.json({ status, code }, { status });
    fetch
      .mockResolvedValueOnce(problem(404, 'QUEUE_WINDOW_NOT_FOUND'))
      .mockResolvedValueOnce(problem(404, 'SCHEDULE_NOT_FOUND'))
      .mockResolvedValueOnce(problem(403, 'FORBIDDEN'));

    await expect(getQueueWindow(9)).resolves.toBeNull();
    await expect(getQueueWindow(9)).rejects.toMatchObject({
      code: 'SCHEDULE_NOT_FOUND',
    });
    await expect(getQueueWindow(9)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('공연·예매 목록의 필터와 커서를 요청에 전달하고 목록을 파싱한다', async () => {
    const fetch = stubGateway();
    const performances = {
      items: [
        {
          id: 1,
          organizerId: 3,
          title: '공연',
          venueName: '공연장',
          status: 'CANCELLED',
          createdAt: date,
        },
      ],
      nextCursor: 1,
    };
    const bookings = {
      items: [
        {
          bookingId: 2,
          memberId: 3,
          scheduleId: 4,
          performanceTitle: '공연',
          status: 'PENDING',
          totalAmount: 1000,
          createdAt: date,
        },
      ],
      nextCursor: null,
    };
    fetch
      .mockResolvedValueOnce(Response.json(performances))
      .mockResolvedValueOnce(Response.json(bookings));
    await expect(
      listAdminPerformances({
        status: 'CANCELLED',
        title: '공연 A',
        organizerId: 3,
        cursor: 9,
      }),
    ).resolves.toEqual(performances);
    await expect(
      listAdminBookings({
        status: 'PENDING',
        memberId: 3,
        scheduleId: 4,
        performanceId: 1,
        createdFrom: date,
      }),
    ).resolves.toEqual(bookings);
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      'http://gateway.test/api/v1/admin/performances?status=CANCELLED&title=%EA%B3%B5%EC%97%B0+A&organizerId=3&cursor=9',
      'http://gateway.test/api/v1/admin/bookings?status=PENDING&memberId=3&scheduleId=4&performanceId=1&createdFrom=2026-01-01T00%3A00%3A00Z',
    ]);
    expect(
      new Headers(fetch.mock.calls[0][1]?.headers).get('Authorization'),
    ).toBe('Bearer test-token');
  });

  it('예매 상세와 결제 배열을 검증하고 잘못된 결제 응답을 거부한다', async () => {
    const fetch = stubGateway();
    const booking = {
      bookingId: 8,
      memberId: 3,
      scheduleId: 4,
      status: 'CANCELLED',
      cancelReason: 'PERFORMANCE_CANCELLED',
      performanceTitle: '공연',
      startsAt: date,
      listAmount: 1000,
      discountAmount: 0,
      payableAmount: 1000,
      coupon: null,
      createdAt: date,
      expiresAt: date,
      seats: [{ seatId: 1, label: 'A1', price: 1000 }],
    };
    fetch
      .mockResolvedValueOnce(Response.json(booking))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json([{ bookingId: 8 }]));
    await expect(getAdminBooking(8)).resolves.toEqual(booking);
    await expect(getAdminPayment(8)).resolves.toEqual([]);
    await expect(getAdminPayment(8)).rejects.toMatchObject({
      code: 'BAD_UPSTREAM_RESPONSE',
    });
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      'http://gateway.test/api/v1/admin/bookings/8',
      'http://gateway.test/api/v1/admin/payments?bookingId=8',
      'http://gateway.test/api/v1/admin/payments?bookingId=8',
    ]);
  });

  it('회원과 공연에 정지 사유를 보내고 해제는 본문 없이 요청한다', async () => {
    const fetch = stubGateway().mockImplementation(async (_url, init) =>
      Response.json({
        id: 1,
        status: init?.method === 'PUT' ? 'SUSPENDED' : 'ACTIVE',
      }),
    );
    await expect(suspendMember(1, '회원 사유')).resolves.toEqual({
      id: 1,
      status: 'SUSPENDED',
    });
    await expect(reinstateMember(1)).resolves.toEqual({
      id: 1,
      status: 'ACTIVE',
    });
    await expect(suspendPerformance(1, '공연 사유')).resolves.toEqual({
      id: 1,
      status: 'SUSPENDED',
    });
    await expect(resumePerformance(1)).resolves.toEqual({
      id: 1,
      status: 'ACTIVE',
    });
    expect(
      fetch.mock.calls.map(([url, init]) => [
        new URL(String(url)).pathname,
        init?.method,
        init?.body,
      ]),
    ).toEqual([
      ['/api/v1/admin/members/1/suspension', 'PUT', '{"reason":"회원 사유"}'],
      ['/api/v1/admin/members/1/suspension', 'DELETE', undefined],
      [
        '/api/v1/admin/performances/1/suspension',
        'PUT',
        '{"reason":"공연 사유"}',
      ],
      ['/api/v1/admin/performances/1/suspension', 'DELETE', undefined],
    ]);
  });

  it('관리자 취소 경로에 사유를 보내고 응답을 검증한다', async () => {
    const fetch = stubGateway();
    const booking = {
      bookingId: 8,
      status: 'CANCELLED',
      totalAmount: 1000,
      expiresAt: date,
      seats: [{ seatId: 1, label: 'A1', price: 1000 }],
    };
    const performance = { id: 1, status: 'CANCELLED' };
    fetch.mockResolvedValueOnce(Response.json(booking));
    fetch.mockResolvedValueOnce(Response.json(performance));
    fetch.mockResolvedValueOnce(Response.json({ id: 1, status: 'UNKNOWN' }));

    await expect(forceCancelBooking(8, '중복 예매')).resolves.toEqual(booking);
    await expect(cancelPerformance(1, '공연장 사정')).resolves.toEqual(
      performance,
    );
    await expect(cancelPerformance(1, '공연장 사정')).rejects.toMatchObject({
      code: 'BAD_UPSTREAM_RESPONSE',
    });
    expect(
      fetch.mock.calls
        .slice(0, 2)
        .map(([url, init]) => [
          new URL(String(url)).pathname,
          init?.method,
          init?.body,
        ]),
    ).toEqual([
      [
        '/api/v1/admin/bookings/8/cancellation',
        'POST',
        '{"reason":"중복 예매"}',
      ],
      [
        '/api/v1/admin/performances/1/cancellation',
        'PUT',
        '{"reason":"공연장 사정"}',
      ],
    ]);
  });

  it('취소 요청의 409와 400 ProblemDetail 코드를 전달한다', async () => {
    const fetch = stubGateway();
    fetch
      .mockResolvedValueOnce(
        Response.json(
          { status: 409, code: 'INVALID_BOOKING_STATE' },
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json(
          { status: 400, code: 'INVALID_REQUEST' },
          { status: 400 },
        ),
      );

    await expect(forceCancelBooking(8, '중복 예매')).rejects.toMatchObject({
      status: 409,
      code: 'INVALID_BOOKING_STATE',
    });
    await expect(cancelPerformance(1, '공연장 사정')).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_REQUEST',
    });
  });
});
