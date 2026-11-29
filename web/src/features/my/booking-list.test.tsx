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
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

import { BookingList } from './booking-list';

afterEach(cleanup);

it('결제 상태 조회 실패를 안내한다', () => {
  render(
    <BookingList
      view={{
        paymentsStatus: 'unavailable',
        couponsStatus: 'ok',
        coupons: [],
        bookings: [],
        nextCursor: null,
        serverTime: '2026-11-12T04:10:00Z',
      }}
    />,
  );
  expect(
    screen.getByText('결제 상태를 불러오지 못했습니다'),
  ).toBeInTheDocument();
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

it('예매 취소는 확인 다이얼로그를 거친다', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true });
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
