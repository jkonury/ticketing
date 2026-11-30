import { describe, expect, it } from 'vitest';
import { readSettlementFilters } from './admin-filters';

describe('관리자 정산 필터', () => {
  const now = new Date('2026-11-29T15:00:00Z');

  it('서울 기준 오늘을 포함해 최근 7일을 기본 기간으로 사용한다', () => {
    expect(readSettlementFilters({}, now)).toStrictEqual({
      from: '2026-11-24',
      to: '2026-11-30',
    });
  });

  it('빈 값과 잘못된 ID를 쿼리에서 제거한다', () => {
    expect(
      readSettlementFilters(
        {
          from: '',
          to: '',
          organizerId: '-1',
          performanceId: '1.5',
          cursor: '',
        },
        now,
      ),
    ).toStrictEqual({ from: '2026-11-24', to: '2026-11-30' });
  });

  it('지정한 기간과 ID 및 불투명 커서를 유지한다', () => {
    expect(
      readSettlementFilters(
        {
          from: '2026-11-01',
          to: '2026-11-10',
          organizerId: '7',
          performanceId: '11',
          cursor: 'opaque-cursor',
        },
        now,
      ),
    ).toStrictEqual({
      from: '2026-11-01',
      to: '2026-11-10',
      organizerId: 7,
      performanceId: 11,
      cursor: 'opaque-cursor',
    });
  });
});
