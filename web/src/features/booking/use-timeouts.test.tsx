import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTimeouts } from './use-timeouts';

function Host({ onSchedule }: { onSchedule: (schedule: Schedule) => void }) {
  onSchedule(useTimeouts());
  return null;
}
type Schedule = ReturnType<typeof useTimeouts>;

describe('useTimeouts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function setup() {
    let schedule!: Schedule;
    const view = render(<Host onSchedule={(fn) => (schedule = fn)} />);
    return {
      view,
      schedule: (...args: Parameters<Schedule>) => schedule(...args),
    };
  }

  it('지정한 시간이 지나면 콜백을 한 번 실행한다', () => {
    const { schedule } = setup();
    const callback = vi.fn();

    schedule(callback, 1500);
    act(() => vi.advanceTimersByTime(1499));
    expect(callback).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    act(() => vi.advanceTimersByTime(5000));

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('언마운트하면 대기 중인 타이머를 모두 취소한다', () => {
    const { view, schedule } = setup();
    const callbacks = [vi.fn(), vi.fn()];
    schedule(callbacks[0], 1000);
    schedule(callbacks[1], 2000);

    view.unmount();
    vi.advanceTimersByTime(5000);

    expect(callbacks[0]).not.toHaveBeenCalled();
    expect(callbacks[1]).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('이미 실행된 타이머는 정리 대상으로 남기지 않는다', () => {
    const { view, schedule } = setup();
    schedule(vi.fn(), 100);
    act(() => vi.advanceTimersByTime(100));

    expect(vi.getTimerCount()).toBe(0);
    view.unmount();
  });

  it('다시 렌더링해도 같은 함수를 돌려준다', () => {
    const seen: Schedule[] = [];
    const view = render(<Host onSchedule={(fn) => seen.push(fn)} />);

    view.rerender(<Host onSchedule={(fn) => seen.push(fn)} />);

    expect(new Set(seen).size).toBe(1);
  });
});
