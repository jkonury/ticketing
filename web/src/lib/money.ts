/** 천 단위 쉼표를 붙인 수. 석 수처럼 단위가 따로 붙는 곳에서 쓴다. */
export function formatNumber(value: number) {
  return value.toLocaleString('ko-KR');
}

export function formatWon(amount: number) {
  return `${formatNumber(amount)}원`;
}

export function formatCount(count: number) {
  return `${formatNumber(count)}건`;
}

/** 가격 범위 표기. 모두 만원 단위면 `5–14만원`, 아니면 원 단위로 쓴다. */
export function priceRange(prices: number[]) {
  if (prices.length === 0) return null;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  if (min === max) return formatWon(min);
  if (min % 10000 === 0 && max % 10000 === 0)
    return `${min / 10000}–${max / 10000}만원`;
  return `${formatNumber(min)}–${formatNumber(max)}원`;
}
