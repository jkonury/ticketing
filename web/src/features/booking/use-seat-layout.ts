import { useMemo } from 'react';
import type { Seat } from './booking-shared';

const rowOrder = new Intl.Collator('ko-KR', { numeric: true });

export type SeatRow = { row: string; seats: Seat[] };
export type SeatSectionLayout = { section: string; rows: SeatRow[] };
export type SeatPosition = { line: number; column: number };
export type SeatLayout = {
  sections: SeatSectionLayout[];
  /** 방향키 이동 단위. 구역 순서대로 이어 붙인 열 목록이다. */
  lines: Seat[][];
  positions: Map<number, SeatPosition>;
};

/** 좌석을 구역과 열로 묶는다. 구역은 처음 나온 순서를, 열은 숫자 크기순을 따른다. */
export function buildSeatLayout(seats: Seat[]): SeatLayout {
  const sections: SeatSectionLayout[] = [];
  for (const seat of seats) {
    let section = sections.find((item) => item.section === seat.section);
    if (!section) {
      section = { section: seat.section, rows: [] };
      sections.push(section);
    }
    let row = section.rows.find((item) => item.row === seat.row);
    if (!row) {
      row = { row: seat.row, seats: [] };
      section.rows.push(row);
    }
    row.seats.push(seat);
  }
  for (const section of sections) {
    section.rows.sort((a, b) => rowOrder.compare(a.row, b.row));
  }
  const lines = sections.flatMap((section) =>
    section.rows.map((row) => row.seats),
  );
  const positions = new Map<number, SeatPosition>();
  lines.forEach((line, lineIndex) => {
    line.forEach((seat, column) =>
      positions.set(seat.seatId, { line: lineIndex, column }),
    );
  });
  return { sections, lines, positions };
}

export function useSeatLayout(seats: Seat[]) {
  return useMemo(() => buildSeatLayout(seats), [seats]);
}
