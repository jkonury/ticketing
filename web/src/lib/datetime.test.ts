import { expect, it } from 'vitest';
import { dDayLabel, formatSeoul, seoulLocalToInstant } from './datetime';
it('한국 시각을 일관된 오전·오후 표기로 표시한다', () => {
  expect(formatSeoul('2026-11-20T08:00:00Z')).toBe('2026. 11. 20. 오후 5:00');
  expect(formatSeoul('2026-11-19T15:05:00Z')).toBe('2026. 11. 20. 오전 12:05');
  expect(formatSeoul('2026-11-20T03:09:00Z')).toBe('2026. 11. 20. 오후 12:09');
});
it('한국 시각을 UTC로 변환한다', () => {
  expect(seoulLocalToInstant('2026-12-01T19:30')).toBe(
    '2026-12-01T10:30:00.000Z',
  );
  expect(() => seoulLocalToInstant('2026-02-30T19:30')).toThrow();
});

it('D-day는 서울 날짜 기준으로 센다', () => {
  // 2026-12-02 23:30 KST
  const now = new Date('2026-12-02T14:30:00Z');
  expect(dDayLabel('2026-12-02T10:00:00Z', now)).toBe('D-day');
  // 서울로는 12-03 00:10, UTC 날짜는 12-02
  expect(dDayLabel('2026-12-02T15:10:00Z', now)).toBe('D-1');
  expect(dDayLabel('2026-12-24T10:30:00Z', now)).toBe('D-22');
  expect(dDayLabel('2026-12-01T10:00:00Z', now)).toBeNull();
});
