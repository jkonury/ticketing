import { describe, expect, it } from 'vitest';
import { formatCount, formatNumber, formatWon, priceRange } from './money';

describe('금액·건수 표기', () => {
  it('금액은 천 단위 쉼표와 원 단위로 쓴다', () => {
    expect(formatWon(0)).toBe('0원');
    expect(formatWon(1234567)).toBe('1,234,567원');
    expect(formatWon(-5000)).toBe('-5,000원');
  });

  it('건수는 천 단위 쉼표와 건 단위로 쓴다', () => {
    expect(formatCount(0)).toBe('0건');
    expect(formatCount(1234)).toBe('1,234건');
  });

  it('단위 없는 수는 천 단위 쉼표만 붙인다', () => {
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(1234567)).toBe('1,234,567');
  });
});

describe('가격 범위 표기', () => {
  it('가격이 없으면 표기하지 않는다', () => {
    expect(priceRange([])).toBeNull();
  });

  it('가격이 하나뿐이면 금액으로 쓴다', () => {
    expect(priceRange([15000])).toBe('15,000원');
    expect(priceRange([8000, 8000])).toBe('8,000원');
  });

  it('모두 만원 단위면 만원으로 줄여 쓴다', () => {
    expect(priceRange([140000, 50000, 90000])).toBe('5–14만원');
  });

  it('만원 단위가 아닌 가격이 있으면 원 단위로 쓴다', () => {
    expect(priceRange([55000, 140000])).toBe('55,000–140,000원');
  });
});
