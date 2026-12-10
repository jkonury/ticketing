import { useCallback, useRef } from 'react';

type LoadReason = 'mount' | 'retry';

/**
 * 요소가 화면에 붙을 때 `load`를 시작하고, 떨어질 때 넘겨 준 `signal`을 중단하는 콜백 ref를
 * 만든다. useEffect를 쓸 수 없어서 마운트 시작·정리를 콜백 ref의 정리 함수로 맡긴다.
 * `retry()`는 같은 `signal`로 `load`를 다시 부르므로 화면이 떨어진 뒤의 응답은 `signal.aborted`로 버린다.
 * `load`는 안정된 함수여야 한다. 바뀌면 ref가 새로 붙어 처음부터 다시 시작한다.
 */
export function useAbortableLoad(
  load: (signal: AbortSignal, reason: LoadReason) => void | Promise<void>,
) {
  const current = useRef<AbortController | null>(null);
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      const controller = new AbortController();
      current.current = controller;
      // ref는 커밋 중에 불린다. load가 곧바로 상태를 바꾸지 않도록 마이크로태스크로 미룬다.
      // Strict Mode의 첫 마운트는 그 사이에 정리되므로 이미 중단된 signal은 시작하지 않는다.
      queueMicrotask(() => {
        if (!controller.signal.aborted) void load(controller.signal, 'mount');
      });
      return () => controller.abort();
    },
    [load],
  );
  const retry = useCallback(() => {
    const controller = current.current;
    if (controller && !controller.signal.aborted)
      void load(controller.signal, 'retry');
  }, [load]);
  return { ref, retry };
}
