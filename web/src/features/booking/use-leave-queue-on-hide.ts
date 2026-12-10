import { useCallback, useRef } from 'react';
import { bffFetch } from '@/features/bff/client';

/**
 * 예매 화면이 사라질 때 대기열에서 나가는 콜백 ref를 만든다. `onHide`로 입장·좌석 선택 같은
 * 화면 상태를 함께 버린다. `onHide`는 안정된 함수여야 한다. 바뀌면 ref가 다시 붙으면서
 * 정리 함수가 실행돼 대기열에서 나가 버린다.
 *
 * cacheComponents는 떠난 화면을 Activity로 숨겨 상태를 보존한다. 숨기면 대기열에서 나가므로
 * 상태도 버려야 돌아왔을 때 대기열부터 다시 시작한다.
 */
export function useLeaveQueueOnHide(scheduleId: number, onHide: () => void) {
  const pendingLeave = useRef<{
    scheduleId: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  return useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      // 개발 모드에서 같은 회차의 효과가 즉시 다시 실행되면 이탈을 취소한다.
      if (pendingLeave.current?.scheduleId === scheduleId) {
        clearTimeout(pendingLeave.current.timer);
        pendingLeave.current = null;
      }
      return () => {
        onHide();
        const timer = setTimeout(() => {
          void bffFetch(`/api/queues/${scheduleId}/entries/me`, 'DELETE').catch(
            () => {},
          );
        }, 0);
        pendingLeave.current = { scheduleId, timer };
      };
    },
    [scheduleId, onHide],
  );
}
