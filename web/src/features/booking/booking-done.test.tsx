import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BookingDone } from './booking-done';

afterEach(cleanup);

describe('예매 완료 티켓', () => {
  it('공연·좌석·예매 번호·매수·결제 금액과 이동 링크를 보여 준다', () => {
    render(
      <BookingDone
        schedule={{
          id: 3,
          performanceTitle: '라스트 발레 나이트',
          startsAt: '2026-12-24T10:30:00Z',
          performance: { id: 9, venueName: '새봄 콘서트홀' },
        }}
        booking={{
          bookingId: 42,
          expiresAt: '2099-01-01T00:00:00Z',
          serverTime: '2098-12-31T23:00:00Z',
          totalAmount: 280000,
          seats: [
            { seatId: 1, label: '1층 A구역 1열 1번', price: 140000 },
            { seatId: 2, label: '1층 A구역 1열 2번', price: 140000 },
          ],
        }}
        payableAmount={275000}
      />,
    );

    expect(screen.getByRole('heading', { name: '예매 완료' })).toBeVisible();
    const ticket = screen.getByRole('article', { name: '예매 티켓' });
    expect(
      within(ticket).getByRole('heading', { name: '라스트 발레 나이트' }),
    ).toBeVisible();
    expect(within(ticket).getByText('새봄 콘서트홀')).toBeVisible();
    expect(
      within(ticket).getByText('1층 A구역 1열 1번 · 1층 A구역 1열 2번'),
    ).toBeVisible();
    expect(within(ticket).getByText('42')).toBeVisible();
    expect(within(ticket).getByText('2매')).toBeVisible();
    expect(within(ticket).getByText('275,000원')).toBeVisible();
    expect(screen.getByRole('link', { name: '내 예매 보기' })).toHaveAttribute(
      'href',
      '/my',
    );
    expect(
      screen.getByRole('link', { name: '다른 공연 보기' }),
    ).toHaveAttribute('href', '/');
  });
});
