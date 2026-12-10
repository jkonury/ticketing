import { describe, expect, it } from 'vitest';
import type { Seat } from './booking-shared';
import { buildSeatLayout } from './use-seat-layout';

let nextId = 1;
function seat(section: string, row: string, number: number): Seat {
  return {
    seatId: nextId++,
    section,
    row,
    number,
    grade: 'R',
    price: 10000,
  };
}

describe('좌석 배치 계산', () => {
  it('좌석이 없으면 빈 배치를 돌려준다', () => {
    const layout = buildSeatLayout([]);
    expect(layout.sections).toEqual([]);
    expect(layout.lines).toEqual([]);
    expect(layout.positions.size).toBe(0);
  });

  it('구역은 처음 나온 순서를 지키고 열은 숫자 크기순으로 정렬한다', () => {
    const layout = buildSeatLayout([
      seat('B', '10', 1),
      seat('A', '2', 1),
      seat('B', '2', 1),
      seat('A', '10', 1),
      seat('A', '1', 1),
    ]);

    expect(layout.sections.map(({ section }) => section)).toEqual(['B', 'A']);
    expect(
      layout.sections.map(({ rows }) => rows.map(({ row }) => row)),
    ).toEqual([
      ['2', '10'],
      ['1', '2', '10'],
    ]);
  });

  it('같은 열의 좌석은 들어온 순서를 지킨다', () => {
    const third = seat('A', '1', 3);
    const first = seat('A', '1', 1);
    const second = seat('A', '1', 2);
    const layout = buildSeatLayout([third, first, second]);

    expect(layout.sections[0].rows[0].seats).toEqual([third, first, second]);
  });

  it('열 단위 목록은 구역 순서대로 이어 붙이고 좌석마다 줄과 칸을 가리킨다', () => {
    const b1 = seat('B', '1', 1);
    const a2 = seat('A', '2', 1);
    const a1 = seat('A', '1', 1);
    const a1Next = seat('A', '1', 2);
    const layout = buildSeatLayout([b1, a2, a1, a1Next]);

    expect(layout.lines).toEqual([[b1], [a1, a1Next], [a2]]);
    expect(layout.positions.get(b1.seatId)).toEqual({ line: 0, column: 0 });
    expect(layout.positions.get(a1.seatId)).toEqual({ line: 1, column: 0 });
    expect(layout.positions.get(a1Next.seatId)).toEqual({ line: 1, column: 1 });
    expect(layout.positions.get(a2.seatId)).toEqual({ line: 2, column: 0 });
  });
});
