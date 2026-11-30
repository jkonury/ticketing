import { describe, expect, it } from 'vitest';
import { readSalesStatsFilters, readSettlementFilters } from './admin-filters';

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

describe('관리자 판매 통계 필터', () => {
  const now = new Date('2026-11-29T15:00:00Z');

  it('서울 기준 전일까지 최근 30일을 기본값으로 사용한다', () => {
    expect(readSalesStatsFilters({}, now)).toStrictEqual({
      from: '2026-10-31',
      to: '2026-11-29',
    });
  });

  it.each(
    ['', '-1', '1.5', '9007199254740992', ['1', '2']].map((performanceId) => ({
      performanceId,
    })),
  )(
    '빈 날짜와 잘못된 공연 ID를 제거한다 ($performanceId)',
    ({ performanceId }) => {
      expect(
        readSalesStatsFilters({ from: ' ', to: '', performanceId }, now),
      ).toStrictEqual({
        from: '2026-10-31',
        to: '2026-11-29',
      });
    },
  );

  it('지정한 기간과 공연 ID를 유지한다', () => {
    expect(
      readSalesStatsFilters(
        { from: ' 2026-11-02 ', to: '2026-11-10', performanceId: '11' },
        now,
      ),
    ).toStrictEqual({
      from: '2026-11-02',
      to: '2026-11-10',
      performanceId: 11,
    });
  });
});
