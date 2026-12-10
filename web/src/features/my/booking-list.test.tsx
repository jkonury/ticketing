import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { MyPageView } from '@/server/aggregate/my-page';
import { CancelButton } from './cancel-button';

const refresh = vi.fn();
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push }),
}));

import { BookingList } from './booking-list';

afterEach(cleanup);

it('결제 상태 조회 실패를 안내한다', () => {
  render(
    <BookingList
      view={{
        tab: 'upcoming',
        paymentsStatus: 'unavailable',
        couponsStatus: 'ok',
        coupons: [],
        bookings: [],
        nextCursor: null,
        serverTime: '2026-11-12T04:10:00Z',
      }}
    />,
  );
  expect(screen.getByText('결제 상태를 불러오지 못했어요')).toBeInTheDocument();
});

it('서버 시각 기준으로 결제를 재개할 수 있는 카드에만 결제 버튼과 마감 시각을 표시한다', () => {
  const serverTime = '2026-11-12T04:10:00Z';
  const pending: MyPageView['bookings'][number] = {
    id: 7,
    performanceId: 2,
    title: '결제 전 공연',
    status: 'PENDING',
    startsAt: '2026-12-12T04:00:00Z',
    seatCount: 1,
    amount: 10000,
    createdAt: '2026-11-12T04:09:00Z',
    expiresAt: '2026-11-12T04:12:00Z',
    paymentRequestedAt: null,
    payment: null,
  };
  render(
    <BookingList
      view={{
        tab: 'upcoming',
        bookings: [
          pending,
          {
            ...pending,
            id: 8,
            title: '결제 요청한 공연',
            paymentRequestedAt: '2026-11-12T04:09:30Z',
            payment: { bookingId: 8, status: 'REQUESTED' },
          },
          {
            ...pending,
            id: 9,
            title: '선점이 끝난 공연',
            expiresAt: serverTime,
          },
          { ...pending, id: 10, title: '확정한 공연', status: 'CONFIRMED' },
        ],
        paymentsStatus: 'ok',
        couponsStatus: 'ok',
        coupons: [],
        nextCursor: null,
        serverTime,
      }}
    />,
  );

  const [unpaid, requested, expired, confirmed] = screen
    .getAllByRole('listitem')
    .map((item) => within(item));
  expect(unpaid.getByRole('link', { name: '결제하기' })).toHaveAttribute(
    'href',
    '/bookings/7/payment',
  );
  expect(unpaid.getByRole('button', { name: /^취소$/ })).toBeVisible();
  expect(unpaid.getByText('13:12까지 결제할 수 있어요')).toBeVisible();
  expect(requested.getByText('결제 요청')).toBeVisible();
  for (const card of [requested, expired, confirmed]) {
    expect(card.queryByRole('link', { name: '결제하기' })).toBeNull();
    expect(card.queryByText(/까지 결제할 수 있어요/)).toBeNull();
  }
  expect(requested.queryByRole('button')).toBeNull();
  expect(expired.queryByRole('button')).toBeNull();
  expect(confirmed.getByRole('button', { name: '예매 취소' })).toBeVisible();
});

const base: MyPageView['bookings'][number] = {
  id: 1,
  performanceId: 2,
  title: '공연',
  status: 'CONFIRMED',
  startsAt: '2026-12-12T04:00:00Z',
  seatCount: 1,
  amount: 10000,
  createdAt: '2026-11-12T04:09:00Z',
  expiresAt: '2026-11-12T04:12:00Z',
  paymentRequestedAt: null,
  payment: null,
};
function viewOf(
  tab: MyPageView['tab'],
  bookings: MyPageView['bookings'],
): MyPageView {
  return {
    tab,
    bookings,
    paymentsStatus: 'ok',
    couponsStatus: 'ok',
    coupons: [],
    nextCursor: null,
    serverTime: '2026-12-02T04:00:00Z',
  };
}

it('탭 링크로 이동하고 현재 탭을 aria-current로 알린다', () => {
  render(<BookingList view={viewOf('past', [])} />);
  const nav = within(screen.getByRole('navigation', { name: '예매 구분' }));
  expect(nav.getByRole('link', { name: '지난 공연' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(nav.getByRole('link', { name: '예정' })).toHaveAttribute(
    'href',
    '/my',
  );
  expect(nav.getByRole('link', { name: '예정' })).not.toHaveAttribute(
    'aria-current',
  );
  expect(nav.getByRole('link', { name: '취소' })).toHaveAttribute(
    'href',
    '/my?tab=cancelled',
  );
  expect(screen.getByText('예매 내역이 없어요.')).toBeVisible();
});

it('예정 탭은 회차가 가장 이른 예매를 D-day 카드로 먼저 보여 준다', () => {
  render(
    <BookingList
      view={viewOf('upcoming', [
        {
          ...base,
          id: 1,
          title: '나중 공연',
          startsAt: '2026-12-20T04:00:00Z',
        },
        {
          ...base,
          id: 2,
          title: '가까운 공연',
          startsAt: '2026-12-05T04:00:00Z',
        },
      ])}
    />,
  );
  const [first, second] = screen.getAllByRole('listitem');
  expect(within(first).getByText('가까운 공연')).toBeVisible();
  expect(within(first).getByText('D-3')).toBeVisible();
  expect(within(second).getByText('나중 공연')).toBeVisible();
  expect(within(second).queryByText(/^D-/)).toBeNull();
});

it('지난 공연 탭에는 취소 버튼과 D-day가 없다', () => {
  render(<BookingList view={viewOf('past', [base])} />);
  expect(screen.queryByRole('button', { name: '예매 취소' })).toBeNull();
  expect(screen.queryByText(/^D-/)).toBeNull();
});

it('취소 탭은 취소·만료 예매를 한 줄 행으로 보여 준다', () => {
  render(
    <BookingList
      view={viewOf('cancelled', [
        { ...base, id: 3, title: '취소한 공연', status: 'CANCELLED' },
        { ...base, id: 4, title: '만료된 공연', status: 'EXPIRED' },
      ])}
    />,
  );
  const [cancelled, expired] = screen
    .getAllByRole('listitem')
    .map((item) => within(item));
  expect(cancelled.getByText('취소한 공연')).toBeVisible();
  expect(cancelled.getByText('취소')).toBeVisible();
  expect(expired.getByText('만료된 공연')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
});

it('예매 취소는 확인 다이얼로그를 거친다', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetchMock);
  render(<CancelButton id={7} />);
  fireEvent.click(screen.getByRole('button', { name: '예매 취소' }));
  expect(
    await screen.findByRole('dialog', { name: '예매를 취소할까요?' }),
  ).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '돌아가기' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '예매 취소' }));
  fireEvent.click(await screen.findByRole('button', { name: '확인' }));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith('/api/bookings/7/cancel', {
      method: 'POST',
    }),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalled());
});

it('예매 취소가 실패하면 안내하고, 세션이 만료됐으면 로그인 화면으로 이동한다', async () => {
  push.mockClear();
  refresh.mockClear();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ code: 'SESSION_EXPIRED' }, { status: 401 }),
      ),
  );
  render(<CancelButton id={7} />);
  fireEvent.click(screen.getByRole('button', { name: '예매 취소' }));
  fireEvent.click(await screen.findByRole('button', { name: '확인' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '취소하지 못했어요. 다시 시도해 주세요.',
  );
  expect(push).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledWith('/login');
  expect(refresh).not.toHaveBeenCalled();
});
