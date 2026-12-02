export function formatSeoul(value: string) {
  const { date, time } = formatSeoulParts(value);
  return `${date} ${time}`;
}

export function formatSeoulClock(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value));
}

export function formatSeoulParts(value: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  const hour = Number(part('hour'));
  return {
    date: `${part('year')}. ${part('month')}. ${part('day')}.`,
    time: `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${part('minute')}`,
  };
}
export function instantToSeoulLocal(value: string) {
  return new Date(new Date(value).getTime() + 9 * 3600000)
    .toISOString()
    .slice(0, 16);
}

export function seoulLocalToInstant(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new Error('INVALID_DATETIME');
  const date = new Date(`${value}:00+09:00`);
  if (Number.isNaN(date.getTime())) throw new Error('INVALID_DATETIME');
  const local = instantToSeoulLocal(date.toISOString());
  if (local !== value) throw new Error('INVALID_DATETIME');
  return date.toISOString();
}
export function seoulDate(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** 서울 날짜 기준 남은 일수 라벨. 오늘이면 `D-day`, 지난 회차는 null. */
export function dDayLabel(startsAt: string, now: Date) {
  const days = Math.round(
    (Date.parse(seoulDate(new Date(startsAt))) - Date.parse(seoulDate(now))) /
      86_400_000,
  );
  if (days < 0) return null;
  return days === 0 ? 'D-day' : `D-${days}`;
}

const seoulDayLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
});

/** `12월 26일 (금)` 형태. 날짜 선택 칸과 예매 버튼 문구에 쓴다. */
export function formatSeoulDay(value: string) {
  return seoulDayLabel.format(new Date(value));
}

/** 서울 날짜(YYYY-MM-DD). 같은 날 회차를 묶는 키로 쓴다. */
export function seoulDayKey(value: string) {
  return seoulDate(new Date(value));
}

/** `12.26` 형태의 짧은 월.일 */
export function formatSeoulMonthDay(value: string) {
  const [, month, day] = seoulDayKey(value).split('-');
  return `${Number(month)}.${Number(day)}`;
}
