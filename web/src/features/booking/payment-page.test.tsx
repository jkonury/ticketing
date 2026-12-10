import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Page from '@/app/bookings/[id]/payment/page';
import { ApiError } from '@/lib/problem';
import { getBooking } from '@/server/api/booking';
import { getSchedule } from '@/server/api/catalog';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/server/api/booking', () => ({ getBooking: vi.fn() }));
vi.mock('@/server/api/catalog', () => ({
  getSchedule: vi.fn(),
  getPerformance: vi.fn(),
}));
const now = '2026-11-29T00:00:00Z';
const detail = {
  bookingId: 7,
  scheduleId: 3,
  performanceTitle: '공연',
  status: 'PENDING',
  startsAt: '2026-12-01T00:00:00Z',
  createdAt: now,
  expiresAt: '2026-11-29T00:03:00Z',
  totalAmount: 10000,
  listAmount: 10000,
  discountAmount: 1000,
  payableAmount: 9000,
  coupon: {
    issuedCouponId: 2,
    state: 'RESERVED' as const,
    discountAmount: 1000,
  },
  seats: [{ seatId: 1, label: 'A 1-1', price: 10000 }],
};

describe('결제 페이지', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    vi.mocked(getBooking).mockResolvedValue(detail);
    vi.mocked(getSchedule).mockRejectedValue(new ApiError(504));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json([])));
    router.replace.mockClear();
    router.push.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function openPayment() {
    await act(async () => {
      render(await Page({ params: Promise.resolve({ id: '7' }) }));
    });
  }

  it('선점이 남은 예매는 회차 부가 조회를 실패해도 결제할 수 있다', async () => {
    await openPayment();
    expect(screen.getByRole('heading', { name: '공연' })).toBeVisible();
    expect(screen.getByText('03:00')).toBeVisible();
    expect(screen.getByText('A 1-1')).toBeVisible();
    expect(screen.getByTestId('payable-amount')).toHaveTextContent('9,000원');
    expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled();
  });

  it('요청한 뒤에는 선점 시간이 지나도 처리 중 상태를 보이고 결과를 조회한다', async () => {
    vi.mocked(getBooking).mockResolvedValue({
      ...detail,
      expiresAt: now,
      paymentRequestedAt: now,
    });
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ status: 'CONFIRMED', payableAmount: 9000 }),
    );
    await openPayment();
    expect(screen.getByRole('status')).toHaveTextContent(
      '결제를 처리하고 있어요',
    );
    expect(screen.queryByRole('button', { name: '결제하기' })).toBeNull();

    await act(async () => vi.advanceTimersByTimeAsync(1000));

    expect(fetch).toHaveBeenCalledWith('/api/bookings/7', { method: 'GET' });
    expect(screen.getByRole('heading', { name: '예매 완료' })).toBeVisible();
    expect(screen.getByText('9,000원')).toBeVisible();
  });

  it('결제를 요청하면 추가 제출을 막고 결과를 조회한다', async () => {
    vi.mocked(fetch).mockImplementation(async (path) => {
      if (path === '/api/me/coupons') return Response.json([]);
      if (path === '/api/bookings/7/payments')
        return Response.json({ status: 'PENDING' }, { status: 202 });
      return Response.json({ status: 'CONFIRMED', payableAmount: 9000 });
    });
    await openPayment();

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: '결제하기' })),
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      '결제를 처리하고 있어요',
    );
    expect(screen.queryByRole('button', { name: '결제하기' })).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByRole('heading', { name: '예매 완료' })).toBeVisible();
  });

  it('확정 예매는 완료 화면을 바로 표시한다', async () => {
    vi.mocked(getBooking).mockResolvedValue({ ...detail, status: 'CONFIRMED' });
    await openPayment();
    expect(screen.getByRole('heading', { name: '예매 완료' })).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['EXPIRED', 'CANCELLED', 'PENDING'])(
    '%s 상태에서 선점이 끝났으면 마이페이지로 안내한다',
    async (status) => {
      vi.mocked(getBooking).mockResolvedValue({
        ...detail,
        status,
        expiresAt: now,
      });
      await openPayment();
      expect(
        screen.getByRole('heading', { name: '결제할 수 없어요' }),
      ).toBeVisible();
      expect(screen.getByRole('link', { name: '마이페이지' })).toHaveAttribute(
        'href',
        '/my',
      );
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('예매를 취소하면 같은 회차 좌석 선택으로 이동한다', async () => {
    vi.mocked(fetch).mockImplementation(async (path) =>
      path === '/api/me/coupons' ? Response.json([]) : Response.json({}),
    );
    await openPayment();

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: '취소' })),
    );

    expect(fetch).toHaveBeenCalledWith('/api/bookings/7/cancel', {
      method: 'POST',
    });
    expect(router.replace).toHaveBeenCalledWith('/booking/3');
  });

  it('결제 요청 중 세션이 만료되면 로그인 화면으로 한 번만 이동한다', async () => {
    vi.mocked(fetch).mockImplementation(async (path) =>
      path === '/api/me/coupons'
        ? Response.json([])
        : Response.json({ code: 'SESSION_EXPIRED' }, { status: 401 }),
    );
    await openPayment();

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: '결제하기' })),
    );

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(screen.getByRole('alert')).toHaveTextContent('로그인이 만료됐어요.');
  });
});
