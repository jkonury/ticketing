import { act, cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAbortableLoad } from './use-abortable-load';

type Load = (signal: AbortSignal, reason: 'mount' | 'retry') => void;

function Host({
  load,
  onRetry,
}: {
  load: Load;
  onRetry?: (retry: () => void) => void;
}) {
  const { ref, retry } = useAbortableLoad(load);
  onRetry?.(retry);
  return <div ref={ref} />;
}

describe('useAbortableLoad', () => {
  afterEach(cleanup);

  it('요소가 붙으면 마이크로태스크에서 load를 한 번 부른다', async () => {
    const load = vi.fn<Load>();

    render(<Host load={load} />);
    expect(load).not.toHaveBeenCalled();
    await act(async () => {});

    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0][1]).toBe('mount');
    expect(load.mock.calls[0][0].aborted).toBe(false);
  });

  it('언마운트하면 signal을 중단한다', async () => {
    const load = vi.fn<Load>();
    const view = render(<Host load={load} />);
    await act(async () => {});

    view.unmount();

    expect(load.mock.calls[0][0].aborted).toBe(true);
  });

  it('retry는 같은 signal로 load를 다시 부른다', async () => {
    const load = vi.fn<Load>();
    let retry!: () => void;
    render(<Host load={load} onRetry={(fn) => (retry = fn)} />);
    await act(async () => {});

    act(() => retry());

    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][1]).toBe('retry');
    expect(load.mock.calls[1][0]).toBe(load.mock.calls[0][0]);
  });

  it('붙기 전에 떨어지면 load를 부르지 않는다', async () => {
    const load = vi.fn<Load>();
    const view = render(<Host load={load} />);

    view.unmount();
    await act(async () => {});

    expect(load).not.toHaveBeenCalled();
  });

  it('Strict Mode의 재마운트에서는 앞선 signal을 중단하고 새 signal로 부른다', async () => {
    const load = vi.fn<Load>();

    render(
      <StrictMode>
        <Host load={load} />
      </StrictMode>,
    );
    await act(async () => {});

    const signals = load.mock.calls.map(([signal]) => signal);
    expect(signals.at(-1)?.aborted).toBe(false);
    expect(signals.slice(0, -1).every((signal) => signal.aborted)).toBe(true);
  });
});
