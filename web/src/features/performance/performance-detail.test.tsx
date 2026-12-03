import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PerformanceDetail } from './performance-detail';
import type { PerformanceDetailView } from '@/server/aggregate/performance-detail';
import { motionViolations } from '@/lib/motion-classes';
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
  layout: null,
  mine: null,
};
const schedules = [
  { id: 2, startsAt: '2026-12-01T10:00:00Z' },
  { id: 3, startsAt: '2026-12-01T13:00:00Z' },
  { id: 4, startsAt: '2026-12-02T10:00:00Z' },
];
const availability = (counts: number[]) =>
  ({
    status: 'ok',
    data: counts.map((availableSeats, i) => ({
      scheduleId: schedules[i].id,
      totalSeats: 10,
      availableSeats,
    })),
  }) as const;

it('잔여 좌석 조회 실패를 안내하고 해당 회차 예매 링크를 표시한다', () => {
  const { getByText, getByRole } = render(<PerformanceDetail view={view} />);
  expect(getByText('잔여 좌석 확인 불가')).toBeInTheDocument();
  expect(getByRole('link', { name: /예매하기$/ })).toHaveAttribute(
    'href',
    '/booking/2',
  );
});

it('머리글에 기간·공연장·회차 수·가격 범위를 보여 준다', () => {
  render(
    <PerformanceDetail
      view={{
        ...view,
        venue: { id: 1, name: '새봄홀' },
        schedules,
        prices: [
          { grade: 'VIP', price: 140000 },
          { grade: 'S', price: 50000 },
        ],
      }}
    />,
  );
  const facts = within(screen.getByRole('region', { name: '공연 개요' }));
  expect(facts.getByText('기간').nextSibling).toHaveTextContent('12.1 – 12.2');
  expect(facts.getByText('공연장').nextSibling).toHaveTextContent('새봄홀');
  expect(facts.getByText('회차').nextSibling).toHaveTextContent('3회');
  expect(facts.getByText('가격').nextSibling).toHaveTextContent('5–14만원');
});

it('날짜를 고르면 그 날의 회차가 나오고 버튼 문구가 바뀐다', async () => {
  const user = userEvent.setup();
  render(
    <PerformanceDetail
      view={{ ...view, schedules, availability: availability([5, 5, 5]) }}
    />,
  );
  const slots = () => within(screen.getByRole('list', { name: '회차 선택' }));
  expect(slots().getAllByRole('button')).toHaveLength(2);
  expect(
    screen.getByRole('link', { name: /오후 7:00 예매하기$/ }),
  ).toHaveAttribute('href', '/booking/2');

  await user.click(slots().getAllByRole('button')[1]);
  expect(
    screen.getByRole('link', { name: /오후 10:00 예매하기$/ }),
  ).toHaveAttribute('href', '/booking/3');

  const dates = within(screen.getByRole('group', { name: '날짜 선택' }));
  await user.click(dates.getAllByRole('button')[1]);
  expect(slots().getAllByRole('button')).toHaveLength(1);
  expect(screen.getByRole('link', { name: /예매하기$/ })).toHaveAttribute(
    'href',
    '/booking/4',
  );
});

it('매진이면 매진을 표시하고 예매를 비활성화하며 매진이 아닌 회차를 먼저 고른다', () => {
  render(
    <PerformanceDetail view={{ ...view, availability: availability([0]) }} />,
  );
  expect(screen.getAllByText('매진').length).toBeGreaterThan(0);
  const disabled = screen
    .getAllByRole('button')
    .filter((button) => (button as HTMLButtonElement).disabled);
  expect(disabled).toHaveLength(1);
  expect(disabled[0]).toHaveTextContent(/매진$/);
  expect(screen.queryByRole('link', { name: /예매하기$/ })).toBeNull();

  cleanup();
  render(
    <PerformanceDetail
      view={{
        ...view,
        schedules: schedules.slice(0, 2),
        availability: availability([0, 4]),
      }}
    />,
  );
  expect(screen.getByRole('link', { name: /예매하기$/ })).toHaveAttribute(
    'href',
    '/booking/3',
  );
});

it('등급별 구역과 공연장 구역 수·좌석 수를 보여 주고 조회 실패는 구분한다', () => {
  const withPrices = {
    ...view,
    prices: [
      { grade: 'VIP', price: 140000 },
      { grade: 'R', price: 100000 },
    ],
  };
  const { rerender } = render(
    <PerformanceDetail
      view={{
        ...withPrices,
        layout: {
          status: 'ok',
          data: {
            sectionCount: 2,
            seatCount: 1200,
            gradeSections: [
              { grade: 'VIP', sections: ['A'] },
              { grade: 'R', sections: ['A', 'B'] },
            ],
          },
        },
      }}
    />,
  );
  const prices = within(
    screen.getByRole('region', { name: '좌석 등급과 가격' }),
  );
  expect(prices.getByRole('row', { name: /VIP/ })).toHaveTextContent(
    /A구역\s*140,000원/,
  );
  expect(prices.getByRole('row', { name: /R/ })).toHaveTextContent(
    'A구역, B구역',
  );
  expect(screen.getByText('2개 구역 · 1,200석')).toBeVisible();

  rerender(
    <PerformanceDetail
      view={{ ...withPrices, layout: { status: 'unavailable' } }}
    />,
  );
  expect(screen.getByText('좌석 배치 조회 실패')).toBeVisible();
  expect(screen.getAllByText('구역 정보 조회 실패')).toHaveLength(2);
});

it('회차를 고르면 예매 버튼 문구가, 날짜를 고르면 회차 목록이 전환되고 모션은 motion-safe로만 붙는다', async () => {
  const user = userEvent.setup();
  render(
    <PerformanceDetail
      view={{ ...view, schedules, availability: availability([5, 5, 5]) }}
    />,
  );
  const list = () => screen.getByRole('list', { name: '회차 선택' });
  const label = () =>
    screen.getByRole('link', { name: /예매하기$/ }).firstElementChild!;
  expect(label()).toHaveClass('motion-safe:animate-value-swap');
  expect(list()).toHaveClass('motion-safe:animate-fade-in');
  for (const button of within(list()).getAllByRole('button')) {
    expect(button).toHaveClass(
      'transition-colors',
      'motion-reduce:transition-none',
    );
  }
  const date = within(screen.getByRole('group', { name: '날짜 선택' }));
  for (const button of date.getAllByRole('button')) {
    expect(button).toHaveClass(
      'transition-colors',
      'motion-reduce:transition-none',
    );
  }

  // 같은 날짜 안에서 회차만 바꾸면 문구만 다시 그리고 회차 목록은 그대로다.
  const firstList = list();
  const firstLabel = label();
  await user.click(within(list()).getAllByRole('button')[1]);
  expect(label()).not.toBe(firstLabel);
  expect(list()).toBe(firstList);

  // 날짜를 바꾸면 회차 목록을 다시 그린다.
  await user.click(date.getAllByRole('button')[1]);
  expect(list()).not.toBe(firstList);
  expect(list()).toHaveClass('motion-safe:animate-fade-in');
  expect(motionViolations(document.body)).toEqual([]);
});

it('매진 문구에도 전환을 붙이고 잔여 좌석 막대는 폭 전환을 쓴다', () => {
  render(
    <PerformanceDetail view={{ ...view, availability: availability([4]) }} />,
  );
  const bar = document.querySelector<HTMLElement>('[style*="width"]')!;
  expect(bar).toHaveClass(
    'transition-[width]',
    'motion-reduce:transition-none',
  );
  cleanup();
  render(
    <PerformanceDetail view={{ ...view, availability: availability([0]) }} />,
  );
  const soldOutLabel = screen
    .getAllByRole('button')
    .find((button) => (button as HTMLButtonElement).disabled)!;
  expect(soldOutLabel.firstElementChild).toHaveClass(
    'motion-safe:animate-value-swap',
  );
});
