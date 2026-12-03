import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BookingDone } from './booking-done';
import { motionViolations } from '@/lib/motion-classes';

afterEach(cleanup);

const props = {
  schedule: {
    id: 3,
    performanceTitle: '라스트 발레 나이트',
    startsAt: '2026-12-24T10:30:00Z',
    performance: { id: 9, venueName: '새봄 콘서트홀' },
  },
  booking: {
    bookingId: 42,
    expiresAt: '2099-01-01T00:00:00Z',
    serverTime: '2098-12-31T23:00:00Z',
    totalAmount: 280000,
    seats: [
      { seatId: 1, label: '1층 A구역 1열 1번', price: 140000 },
      { seatId: 2, label: '1층 A구역 1열 2번', price: 140000 },
    ],
  },
  payableAmount: 275000,
};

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

  it('완료 표시, 안내, 티켓, 이동 버튼이 순서대로 한 번 나타난다', () => {
    const { container } = render(<BookingDone {...props} />);
    const entering = [
      ...container.querySelectorAll<HTMLElement>(
        '[class*="animate-ticket-in"]',
      ),
    ];
    expect(entering).toHaveLength(4);
    expect(entering[0].tagName.toLowerCase()).toBe('svg');
    expect(entering[1]).toContainElement(
      screen.getByRole('heading', { name: '예매 완료' }),
    );
    expect(entering[2]).toBe(
      screen.getByRole('article', { name: '예매 티켓' }),
    );
    expect(entering[3]).toContainElement(
      screen.getByRole('link', { name: '내 예매 보기' }),
    );
    const delays = entering.map((element) =>
      Number(
        /animation-delay:(\d+)ms/.exec(
          element.getAttribute('class') ?? '',
        )?.[1] ?? 0,
      ),
    );
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    // 진입 400ms + 마지막 지연이 ADR 0063의 600ms 한도 안이어야 한다.
    expect(Math.max(...delays) + 400).toBeLessThanOrEqual(600);
    expect(motionViolations(container)).toEqual([]);
  });

  it('모션을 더해도 제목에 초점이 가고 내용은 그대로다', () => {
    render(<BookingDone {...props} />);
    expect(screen.getByRole('heading', { name: '예매 완료' })).toHaveFocus();
  });
});
