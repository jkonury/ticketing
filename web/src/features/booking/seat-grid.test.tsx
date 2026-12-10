import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatGrid, seatLabel } from './seat-grid';
import { SeatSummary } from './seat-summary';
import type { Seat, SeatStatus } from './booking-shared';
import { motionViolations } from '@/lib/motion-classes';
import { seatGradeColors } from '@/lib/seat-grade';

const seats: Seat[] = [
  ...[1, 2, 3].map((number) => ({
    seatId: number,
    section: 'A',
    row: '1',
    number,
    grade: 'VIP',
    price: 150000,
  })),
  ...[1, 2, 3].map((number) => ({
    seatId: 10 + number,
    section: 'A',
    row: '2',
    number,
    grade: 'R',
    price: 100000,
  })),
];
const statuses: Record<number, SeatStatus> = {
  1: 'AVAILABLE',
  2: 'HELD',
  3: 'SOLD',
  11: 'AVAILABLE',
  12: 'AVAILABLE',
  13: 'AVAILABLE',
};

// 실제 화면에서는 Seats가 한 번 계산해 SeatGrid에 넘긴다.
function gradeProps(layout: Seat[]) {
  const grades = seatGradeColors(layout);
  return {
    grades,
    colors: new Map(grades.map(({ grade, color }) => [grade, color])),
  };
}

function setup(selected: number[] = [], onToggle = vi.fn(), layout = seats) {
  render(
    <SeatGrid
      seats={layout}
      {...gradeProps(layout)}
      statuses={statuses}
      selected={selected}
      flashing={new Set([2])}
      interactive
      onToggle={onToggle}
    />,
  );
  return onToggle;
}
const seat = (name: RegExp) => screen.getByRole('button', { name });

describe('좌석 그리드', () => {
  afterEach(cleanup);
  it('요약에서 좌석 이름과 가격을 보여 주고 확인 중에는 해제를 막는다', () => {
    const onRemove = vi.fn();
    const props = {
      schedule: {
        id: 1,
        performanceTitle: '공연',
        startsAt: '2027-01-01T10:00:00Z',
      },
      seats: [seats[0]],
      colors: new Map([[seats[0].grade, 'bg-seat-grade-1']]),
      pending: false,
      notice: '',
      onRemove,
      onSubmit: vi.fn(),
    };
    const view = render(<SeatSummary {...props} ready={false} />);
    const remove = screen.getByRole('button', { name: 'A구역 1열 1번 해제' });
    expect(screen.getByText('VIP석 · 150,000원')).toBeVisible();
    expect(remove).toBeDisabled();
    fireEvent.click(remove);
    expect(onRemove).not.toHaveBeenCalled();
    view.rerender(<SeatSummary {...props} ready />);
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(seats[0]);
  });
  it('남은 선택 수만큼 빈 슬롯을 보여 주고 선택 좌석을 하단 바 칩으로 알린다', () => {
    const props = {
      schedule: {
        id: 1,
        performanceTitle: '공연',
        startsAt: '2027-01-01T10:00:00Z',
      },
      colors: new Map([[seats[0].grade, 'bg-seat-grade-1']]),
      ready: true,
      pending: false,
      notice: '',
      onRemove: vi.fn(),
      onSubmit: vi.fn(),
    };
    const view = render(<SeatSummary {...props} seats={[]} />);
    expect(screen.queryByText(/번째 좌석/)).not.toBeInTheDocument();
    expect(screen.getByText('선택한 좌석이 없어요.')).toBeVisible();

    view.rerender(<SeatSummary {...props} seats={[seats[0]]} />);
    expect(screen.getAllByText(/^\d번째 좌석$/)).toHaveLength(3);
    // 칩은 장식이다. 접근 가능한 목록은 해제 버튼이 있는 하나뿐이다.
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    const dot = document.querySelector('li i');
    expect(dot).toHaveClass('bg-seat-grade-1');
    expect(screen.getAllByText(/A 1열 1번/).length).toBeGreaterThan(0);

    view.rerender(<SeatSummary {...props} seats={seats.slice(0, 4)} />);
    expect(screen.queryByText(/번째 좌석/)).not.toBeInTheDocument();
  });
  it('좌석 레이블에 위치, 등급, 가격, 상태를 담는다', () => {
    expect(seatLabel(seats[0], 'AVAILABLE')).toBe(
      'A구역 1열 1번, VIP석 150,000원, 선택 가능',
    );
    setup([11], vi.fn(), [...seats, { ...seats[0], seatId: 20, row: '3' }]);
    expect(seat(/3열 1번.*확인 중/)).toHaveAttribute('aria-disabled', 'true');
    expect(seat(/1열 2번.*선점됨/)).toHaveAttribute('aria-disabled', 'true');
    expect(seat(/1열 3번.*판매됨/)).toHaveAttribute('aria-disabled', 'true');
    expect(seat(/2열 1번.*내 선택/)).toHaveAttribute('aria-pressed', 'true');
    expect(seat(/1열 1번.*선택 가능/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('회차의 등급을 가격 내림차순, 같은 가격에서는 이름순으로 표시하고 색을 재사용한다', () => {
    setup([], vi.fn(), [
      { ...seats[0], grade: 'R', price: 100000 },
      { ...seats[1], grade: '나', price: 120000 },
      { ...seats[2], grade: 'A', price: 50000 },
      { ...seats[3], grade: 'VIP', price: 150000 },
      { ...seats[4], grade: '가', price: 120000 },
      { ...seats[5], grade: 'S', price: 80000, section: 'B' },
    ]);
    const legend = screen.getByRole('list', { name: '좌석 등급과 가격' });
    const grades = within(legend).getAllByRole('listitem');
    expect(grades.map((item) => item.textContent)).toEqual([
      'VIP 150,000원',
      '가 120,000원',
      '나 120,000원',
      'R 100,000원',
      'S 80,000원',
      'A 50,000원',
    ]);
    expect(grades[0].firstElementChild).toHaveClass('bg-seat-grade-1');
    expect(grades[5].firstElementChild).toHaveClass('bg-seat-grade-1');
    expect(seat(/1열 1번/)).toHaveClass('bg-seat-grade-4');
    expect(seat(/2열 1번/)).toHaveClass('bg-seat-grade-1');
  });

  it('마우스로 좌석 배치를 끌면 좌우로 옮기고 좌석은 선택하지 않는다', () => {
    const onToggle = setup();
    const viewport = document.querySelector<HTMLElement>(
      '[data-seat-viewport]',
    )!;
    viewport.scrollLeft = 100;
    const target = seat(/^A구역 1열 1번,/);
    const pointer = { pointerId: 1, pointerType: 'mouse', button: 0 };

    fireEvent.pointerDown(target, { ...pointer, clientX: 200 });
    fireEvent.pointerMove(target, { ...pointer, clientX: 160 });
    expect(viewport.scrollLeft).toBe(140);
    fireEvent.pointerUp(target, { ...pointer, clientX: 160 });
    fireEvent.click(target);
    expect(onToggle).not.toHaveBeenCalled();

    // 움직임이 기준보다 작으면 클릭으로 보고 좌석을 고른다.
    fireEvent.pointerDown(target, { ...pointer, clientX: 200 });
    fireEvent.pointerMove(target, { ...pointer, clientX: 198 });
    fireEvent.pointerUp(target, { ...pointer, clientX: 198 });
    fireEvent.click(target);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(viewport.scrollLeft).toBe(140);
  });
  it('탭 정지는 하나이고 방향키로 행과 열을 이동한다', () => {
    setup();
    const stops = screen
      .getAllByRole('button', { name: /구역 .+열 \d+번,/ })
      .filter((button) => button.tabIndex === 0);
    expect(stops).toHaveLength(1);
    const first = seat(/1열 1번/);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(seat(/1열 2번/)).toHaveFocus();
    fireEvent.keyDown(seat(/1열 2번/), { key: 'ArrowDown' });
    expect(seat(/2열 2번/)).toHaveFocus();
    expect(seat(/2열 2번/).tabIndex).toBe(0);
    fireEvent.keyDown(seat(/2열 2번/), { key: 'End' });
    expect(seat(/2열 3번/)).toHaveFocus();
    fireEvent.keyDown(seat(/2열 3번/), { key: 'Home' });
    expect(seat(/2열 1번/)).toHaveFocus();
    fireEvent.keyDown(seat(/2열 1번/), { key: 'ArrowUp' });
    expect(seat(/1열 1번/)).toHaveFocus();
  });

  it('두 자릿수 행이 있어도 번호 순으로 표시하고 이동한다', () => {
    setup([], vi.fn(), [
      { ...seats[0], seatId: 20, row: '10' },
      seats[3],
      seats[0],
    ]);
    const buttons = screen.getAllByRole('button', { name: /구역 .+열 \d+번,/ });
    const first = seat(/1열 1번/);
    const second = seat(/2열 1번/);
    const tenth = seat(/10열 1번/);
    expect(buttons).toEqual([first, second, tenth]);
    expect(first.tabIndex).toBe(0);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: 'ArrowDown' });
    expect(tenth).toHaveFocus();
  });

  it('구역 탭과 연결된 좌석 배치 하나만 표시한다', () => {
    setup([], vi.fn(), [...seats, { ...seats[0], seatId: 30, section: 'E' }]);
    const first = screen.getByRole('tab', { name: /^A구역/, selected: true });
    const second = screen.getByRole('tab', { name: /^E구역/, selected: false });
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel', { name: 'A구역' }).id).toBe(
      first.getAttribute('aria-controls'),
    );
    fireEvent.click(second);
    expect(second).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(seat(/E구역 1열 1번/).tabIndex).toBe(0);
    expect(screen.queryByRole('button', { name: /A구역 1열 1번/ })).toBeNull();
  });

  it('스냅샷과 변경분을 받으면 구역별 선택 가능 좌석 수를 갱신한다', () => {
    const layout = [...seats, { ...seats[0], seatId: 30, section: 'B' }];
    const props = {
      seats: layout,
      ...gradeProps(layout),
      selected: [],
      flashing: new Set<number>(),
      interactive: true,
      onToggle: vi.fn(),
    };
    const { rerender } = render(<SeatGrid {...props} statuses={{}} />);
    const first = screen.getByRole('tab', { name: /^A구역/ });
    const second = screen.getByRole('tab', { name: /^B구역/ });
    expect(first).toHaveAccessibleName('A구역 좌석 수 확인 중');

    rerender(
      <SeatGrid {...props} statuses={{ ...statuses, 30: 'AVAILABLE' }} />,
    );
    expect(first).toHaveAccessibleName('A구역 선택 가능 4석');
    expect(second).toHaveAccessibleName('B구역 선택 가능 1석');

    rerender(
      <SeatGrid {...props} statuses={{ ...statuses, 1: 'HELD', 30: 'SOLD' }} />,
    );
    expect(first).toHaveAccessibleName('A구역 선택 가능 3석');
    expect(second).toHaveAccessibleName('B구역 선택 가능 0석');
  });

  it('탭의 좌우 방향키와 좌석의 상하 방향키가 구역을 전환한다', () => {
    setup([], vi.fn(), [...seats, { ...seats[0], seatId: 30, section: 'E' }]);
    const first = screen.getByRole('tab', { name: /^A구역/ });
    const second = screen.getByRole('tab', { name: /^E구역/ });
    act(() => first.focus());
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(second, { key: 'Home' });
    expect(first).toHaveFocus();
    const lastRow = seat(/A구역 2열 2번/);
    act(() => lastRow.focus());
    fireEvent.keyDown(lastRow, { key: 'ArrowDown' });
    const next = seat(/E구역 1열 1번/);
    expect(next).toHaveFocus();
    expect(next.tabIndex).toBe(0);
    expect(second).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(next, { key: 'ArrowUp' });
    expect(seat(/A구역 2열 1번/)).toHaveFocus();
    expect(first).toHaveAttribute('aria-selected', 'true');
  });

  it('포커스하면 툴팁 문구를 보여 주고 선택 가능한 좌석만 토글한다', () => {
    const onToggle = setup();
    act(() => seat(/1열 1번/).focus());
    expect(
      screen.getByText('A구역 1열 1번 · VIP 150,000원'),
    ).toBeInTheDocument();
    fireEvent.click(seat(/1열 2번/));
    fireEvent.click(seat(/1열 3번/));
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.click(seat(/1열 1번/));
    expect(onToggle).toHaveBeenCalledWith(seats[0]);
  });

  it('선택한 칩과 구역 전환에만 모션을 붙이고 감소된 모션에서는 끈다', () => {
    const layout = [...seats, { ...seats[0], seatId: 30, section: 'E' }];
    setup([11], vi.fn(), layout);
    expect(seat(/2열 1번.*내 선택/)).toHaveClass(
      'motion-safe:animate-seat-pick',
    );
    expect(seat(/1열 1번.*선택 가능/)).not.toHaveClass(
      'motion-safe:animate-seat-pick',
    );
    expect(screen.getByRole('group', { name: 'A구역' })).toHaveClass(
      'motion-safe:animate-fade-in',
    );
    expect(seat(/1열 1번.*선택 가능/)).toHaveClass(
      'transition-colors',
      'motion-reduce:transition-none',
    );
    expect(motionViolations(document.body)).toEqual([]);
    fireEvent.click(screen.getByRole('tab', { name: /^E구역/ }));
    expect(screen.getByRole('group', { name: 'E구역' })).toHaveClass(
      'motion-safe:animate-fade-in',
    );
    expect(motionViolations(document.body)).toEqual([]);
  });

  it('선택과 해제 뒤에도 접근성 이름과 눌림 상태가 바뀐다', () => {
    function Harness() {
      const [selected, setSelected] = useState<number[]>([]);
      return (
        <SeatGrid
          seats={seats}
          {...gradeProps(seats)}
          statuses={statuses}
          selected={selected}
          flashing={new Set()}
          interactive
          onToggle={(item) =>
            setSelected((current) =>
              current.includes(item.seatId)
                ? current.filter((id) => id !== item.seatId)
                : [...current, item.seatId],
            )
          }
        />
      );
    }
    render(<Harness />);
    fireEvent.click(seat(/1열 1번/));
    expect(seat(/1열 1번.*내 선택/)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(seat(/1열 1번/));
    expect(seat(/1열 1번.*선택 가능/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('합계는 보조기술에 한 번만 알리고 시각 값만 숫자 전환으로 다시 그린다', () => {
    const props = {
      schedule: {
        id: 1,
        performanceTitle: '공연',
        startsAt: '2027-01-01T10:00:00Z',
      },
      colors: new Map([[seats[0].grade, 'bg-seat-grade-1']]),
      ready: true,
      pending: false,
      notice: '',
      onRemove: vi.fn(),
      onSubmit: vi.fn(),
    };
    const view = render(<SeatSummary {...props} seats={[seats[0]]} />);
    const live = () =>
      document.querySelector<HTMLElement>('[aria-live="polite"]')!;
    const announced = () => {
      const copy = live().cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      return copy.textContent;
    };
    expect(announced()).toBe('1석 선택, 합계 150,000원');
    const before = screen.getByText('150,000원', { selector: '[aria-hidden]' });
    expect(before).toHaveClass('motion-safe:animate-value-swap');

    view.rerender(<SeatSummary {...props} seats={[seats[0], seats[3]]} />);
    expect(announced()).toBe('2석 선택, 합계 250,000원');
    const after = screen.getByText('250,000원', { selector: '[aria-hidden]' });
    expect(after).not.toBe(before);
    expect(motionViolations(view.container)).toEqual([]);
  });
});
