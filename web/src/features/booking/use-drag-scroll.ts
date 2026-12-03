import { useRef, type MouseEvent, type PointerEvent } from 'react';

// 좌석을 고르려던 클릭이 손떨림으로 끌기가 되지 않도록 이 거리부터 끌기로 본다.
const DRAG_THRESHOLD_PX = 5;

/**
 * 마우스로 가로 스크롤 영역을 끌어 옮긴다. 터치는 브라우저 기본 스크롤을 쓴다.
 * 끌기로 끝난 조작은 뒤따르는 클릭을 막아 좌석이 선택되지 않게 한다.
 */
export function useDragScroll() {
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startScroll: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    suppressClick.current = false;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScroll: event.currentTarget.scrollLeft,
      moved: false,
    };
  }
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const distance = event.clientX - state.startX;
    if (!state.moved) {
      if (Math.abs(distance) < DRAG_THRESHOLD_PX) return;
      state.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.currentTarget.dataset.dragging = 'true';
    }
    event.currentTarget.scrollLeft = state.startScroll - distance;
  }
  function onPointerEnd(event: PointerEvent<HTMLElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!state.moved) return;
    suppressClick.current = true;
    // 끌기 뒤 클릭은 같은 작업 안에서 온다. 클릭이 없던 경우 다음 키보드 선택을 막지 않게 푼다.
    setTimeout(() => (suppressClick.current = false), 0);
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onClickCapture,
  };
}
