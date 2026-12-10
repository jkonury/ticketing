import { useMemo, useSyncExternalStore } from 'react';

function createTimeouts() {
  const pending = new Set<ReturnType<typeof setTimeout>>();
  return {
    schedule(callback: () => void, delayMs: number) {
      const timer = setTimeout(() => {
        pending.delete(timer);
        callback();
      }, delayMs);
      pending.add(timer);
    },
    // 구독 해제가 곧 언마운트(또는 Activity로 숨김)이므로 대기 중인 타이머를 모두 취소한다.
    subscribe() {
      return () => {
        pending.forEach(clearTimeout);
        pending.clear();
      };
    },
  };
}
const noSnapshot = () => null;

/**
 * 화면이 사라지면 자동으로 취소되는 `setTimeout`을 돌려준다. 정리할 DOM 요소가 없어도
 * 쓸 수 있도록 useEffect 대신 구독 해제 시점에 타이머를 비운다.
 */
export function useTimeouts() {
  const timeouts = useMemo(() => createTimeouts(), []);
  useSyncExternalStore(timeouts.subscribe, noSnapshot, noSnapshot);
  return timeouts.schedule;
}
