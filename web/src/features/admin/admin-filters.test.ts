import { describe, expect, it } from 'vitest';
import {
  nextPageHref,
  positiveIdField,
  readSalesStatsFilters,
  readSettlementFilters,
} from './admin-filters';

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

describe('관리자 양의 정수 ID 입력', () => {
  it.each([
    ['1', 1],
    ['42', 42],
    ['9007199254740991', 9007199254740991],
  ])('%s를 숫자로 받는다', (value, expected) => {
    expect(positiveIdField.parse(value)).toBe(expected);
  });

  it.each([
    '',
    ' ',
    ' 5 ',
    '-1',
    '0',
    '1e2',
    '1.5',
    '+3',
    'abc',
    '9007199254740992',
  ])('"%s"는 거부한다', (value) => {
    expect(positiveIdField.safeParse(value).success).toBe(false);
  });

  it('폼에 없는 값(null)과 파일은 거부한다', () => {
    expect(positiveIdField.safeParse(null).success).toBe(false);
    expect(positiveIdField.safeParse(new File([], 'a')).success).toBe(false);
  });
});

describe('관리자 목록의 다음 페이지 주소', () => {
  it('필터 순서를 지키고 커서를 마지막에 붙인다', () => {
    expect(
      nextPageHref(
        '/admin/performances',
        { title: '콘서트', organizerId: 7, status: 'ACTIVE' },
        12,
      ),
    ).toBe(
      '/admin/performances?title=%EC%BD%98%EC%84%9C%ED%8A%B8&organizerId=7&status=ACTIVE&cursor=12',
    );
  });

  it('비어 있는 필터는 생략한다', () => {
    expect(
      nextPageHref(
        '/admin/members',
        { email: '', status: 'SUSPENDED', organizerId: undefined, from: null },
        'opaque',
      ),
    ).toBe('/admin/members?status=SUSPENDED&cursor=opaque');
  });

  it('필터가 없으면 커서만 붙인다', () => {
    expect(nextPageHref('/admin/coupons', {}, 5)).toBe(
      '/admin/coupons?cursor=5',
    );
  });

  it('값의 특수문자를 인코딩한다', () => {
    expect(nextPageHref('/admin/members', { email: 'a+b@x.com' }, 1)).toBe(
      '/admin/members?email=a%2Bb%40x.com&cursor=1',
    );
  });
});
