import {
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
} from 'react';
import type { Seat } from './booking-shared';
import type { SeatLayout } from './use-seat-layout';

type Move = 'left' | 'right' | 'up' | 'down' | 'home' | 'end';
const keyMoves: Record<string, Move> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Home: 'home',
  End: 'end',
};

/** 포커스한 좌석과 화면 가장자리·고정 요소 사이에 남기는 여백(px). */
const FOCUS_SPACE = 5;
/** 행 이름표와 좌석 사이의 여백(px). */
const LABEL_GAP = 4;
/** 오른쪽에 좌석이 더 있을 때 가장자리를 덮는 그라데이션의 폭(px, `w-6`). */
const MORE_SEATS_FADE_WIDTH = 24;
/** 예매 요약이 하단 고정에서 옆 칸으로 바뀌는 폭. 표준 `lg` 브레이크포인트와 같다. */
const SUMMARY_SIDE_QUERY = '(min-width: 64rem)';

function revealSeat(button: HTMLButtonElement) {
  const viewport = button.closest<HTMLElement>('[data-seat-viewport]');
  const label = button.parentElement?.previousElementSibling;
  const header = viewport?.parentElement?.previousElementSibling;
  if (!viewport || !label || !header) return;

  const seat = button.getBoundingClientRect();
  if (seat.width === 0) return;
  const left = label.getBoundingClientRect().right + LABEL_GAP;
  const remaining =
    viewport.scrollWidth - viewport.clientWidth - viewport.scrollLeft;
  const right =
    viewport.getBoundingClientRect().right -
    (remaining > 1 ? MORE_SEATS_FADE_WIDTH : FOCUS_SPACE);
  const siteHeaderHeight =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        '--header-height',
      ),
    ) || 0;
  const top =
    Math.max(siteHeaderHeight, header.getBoundingClientRect().bottom) +
    FOCUS_SPACE;
  const summaryHeight = window.matchMedia(SUMMARY_SIDE_QUERY).matches
    ? 0
    : parseFloat(
        getComputedStyle(button).getPropertyValue('--seat-summary-height'),
      ) || 0;
  const bottom = window.innerHeight - summaryHeight - FOCUS_SPACE;
  if (seat.left < left) viewport.scrollBy(seat.left - left, 0);
  else if (seat.right > right) viewport.scrollBy(seat.right - right, 0);
  if (seat.bottom > bottom) window.scrollBy(0, seat.bottom - bottom);
  else if (seat.top < top) window.scrollBy(0, seat.top - top);
}

/** 구역 탭 사이를 방향키·Home·End로 옮긴다. 탭 개수는 `count`로 받는다. */
export function moveTabFocus(
  event: KeyboardEvent<HTMLButtonElement>,
  index: number,
  count: number,
) {
  let next: number;
  switch (event.key) {
    case 'ArrowLeft':
      next = (index + count - 1) % count;
      break;
    case 'ArrowRight':
      next = (index + 1) % count;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = count - 1;
      break;
    default:
      return;
  }
  event.preventDefault();
  const tabs =
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
      '[role="tab"]',
    );
  tabs?.[next]?.focus();
}

export type SeatNavigationHandlers = {
  registerSeat: (id: number, element: HTMLButtonElement | null) => void;
  focusSeat: (element: HTMLButtonElement) => void;
  moveSeat: (event: KeyboardEvent<HTMLButtonElement>, id: number) => void;
};

/**
 * 좌석 그리드의 roving tabindex와 방향키 이동.
 * 이동할 좌석이 다른 구역에 있으면 `onSectionChange`로 구역을 바꾸고, 그 구역이 그려진 뒤 포커스한다.
 */
export function useSeatNavigation({
  lines,
  positions,
  firstId,
  onSectionChange,
}: Pick<SeatLayout, 'lines' | 'positions'> & {
  /** 현재 구역의 첫 좌석. 포커스가 아직 없을 때 탭 순서의 진입점이 된다. */
  firstId: number | undefined;
  onSectionChange: (section: string) => void;
}): SeatNavigationHandlers {
  const refs = useRef(new Map<number, HTMLButtonElement>());
  const tabStop = useRef<HTMLButtonElement | null>(null);
  const pendingFocus = useRef<number | null>(null);

  const focusSeat = useCallback((element: HTMLButtonElement) => {
    if (element === tabStop.current) return;
    // 키 반복 중에는 나가는 좌석과 들어오는 좌석의 탭 순서만 갱신한다.
    if (tabStop.current) tabStop.current.tabIndex = -1;
    element.tabIndex = 0;
    tabStop.current = element;
  }, []);
  const registerSeat = useCallback(
    (id: number, element: HTMLButtonElement | null) => {
      if (element) refs.current.set(id, element);
      else refs.current.delete(id);
    },
    [],
  );
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    pendingFocus.current = null;
    const target = pending === null ? undefined : refs.current.get(pending);
    if (target) {
      target.focus({ preventScroll: true });
      revealSeat(target);
      return;
    }
    const first = firstId === undefined ? undefined : refs.current.get(firstId);
    if (tabStop.current?.isConnected) {
      tabStop.current.tabIndex = 0;
      if (first && first !== tabStop.current) first.tabIndex = -1;
    } else if (first) {
      focusSeat(first);
    }
  }, [positions, firstId, focusSeat]);

  const moveSeat = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, id: number) => {
      const action = keyMoves[event.key];
      const position = positions.get(id);
      if (!action || !position) return;
      event.preventDefault();
      const { line: lineIndex, column } = position;
      const line = lines[lineIndex];
      let next: Seat | undefined;
      if (action === 'left') next = line[column - 1];
      else if (action === 'right') next = line[column + 1];
      else if (action === 'home') next = line[0];
      else if (action === 'end') next = line[line.length - 1];
      else {
        const target = lines[lineIndex + (action === 'up' ? -1 : 1)];
        next = target?.[Math.min(column, target.length - 1)];
      }
      if (!next || next.seatId === id) return;
      const button = refs.current.get(next.seatId);
      if (button) {
        button.focus({ preventScroll: true });
        revealSeat(button);
      } else {
        pendingFocus.current = next.seatId;
        onSectionChange(next.section);
      }
    },
    [lines, positions, onSectionChange],
  );

  return { registerSeat, focusSeat, moveSeat };
}
