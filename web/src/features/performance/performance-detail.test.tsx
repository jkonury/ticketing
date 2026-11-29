import { cleanup, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PerformanceDetail } from './performance-detail';
import type { PerformanceDetailView } from '@/server/aggregate/performance-detail';
vi.mock('next/link', () => ({
  default: (props: ComponentProps<'a'>) => <a {...props} />,
}));

afterEach(cleanup);

const view: PerformanceDetailView = {
  id: 1,
  title: '공연',
  description: '설명',
  genre: null,
  posterUrl: null,
  venue: { id: 1, name: '공연장' },
  prices: [],
  schedules: [{ id: 2, startsAt: '2026-12-01T10:00:00Z' }],
  availability: { status: 'unavailable' },
  mine: null,
};
it('잔여 좌석 조회 실패를 안내하고 해당 회차 예매 링크를 표시한다', () => {
  const { getByText, getByRole } = render(<PerformanceDetail view={view} />);
  expect(getByText('잔여 좌석 확인 불가')).toBeInTheDocument();
  expect(getByRole('link', { name: '예매하기' })).toHaveAttribute(
    'href',
    '/booking/2',
  );
});
it('잔여 좌석이 없으면 매진을 표시하고 예매를 비활성화한다', () => {
  const { getByRole, getByText } = render(
    <PerformanceDetail
      view={{
        ...view,
        availability: {
          status: 'ok',
          data: [{ scheduleId: 2, totalSeats: 10, availableSeats: 0 }],
        },
      }}
    />,
  );
  expect(getByText('매진')).toBeInTheDocument();
  expect(getByRole('button', { name: '예매하기' })).toBeDisabled();
});

it('예매 회차 다음에 등급별 좌석 가격을 읽을 수 있다', () => {
  const { getAllByRole, getByRole } = render(
    <PerformanceDetail
      view={{ ...view, prices: [{ grade: 'VIP', price: 140000 }] }}
    />,
  );
  expect(
    getAllByRole('heading', { level: 2 }).map((item) => item.textContent),
  ).toEqual(['예매 회차', '좌석 가격']);
  expect(getByRole('region', { name: '좌석 가격' })).toHaveTextContent(
    /VIP\s*140,000원/,
  );
});
