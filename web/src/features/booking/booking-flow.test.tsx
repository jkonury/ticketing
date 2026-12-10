import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { Activity, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingAmount } from '@/lib/booking-contract';
import { BookingFlow } from './booking-flow';
import { Payment } from './payment';
import { Seats } from './seats';
import { aheadOf, progressOf, Queue } from './queue';

const stream = vi.hoisted(() => ({
  state: 'open',
  onDisconnect: () => {},
  beforeReconnect: async (_signal: AbortSignal) => {},
  close: vi.fn(),
  restart: vi.fn(),
  handlers: {} as Record<string, (data: unknown, id: string | null) => void>,
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/features/stream/use-event-stream', () => ({
  useEventStream: ({
    request,
    handlers,
    onDisconnect,
    beforeReconnect,
  }: {
    request: { kind: string };
    handlers: typeof stream.handlers;
    onDisconnect?: () => void;
    beforeReconnect?: (signal: AbortSignal) => Promise<void>;
  }) => {
    if (request.kind === 'seats') {
      stream.handlers = handlers;
      stream.onDisconnect = onDisconnect ?? (() => {});
    } else if (beforeReconnect) {
      stream.beforeReconnect = beforeReconnect;
    }
    return {
      state: stream.state,
      close: stream.close,
      restart: stream.restart,
    };
  },
}));
const seats = Array.from({ length: 5 }, (_, index) => ({
  seatId: index + 1,
  section: 'A',
  row: '3',
  number: index + 1,
  grade: 'R',
  price: 10000,
}));
const initialAmount: BookingAmount = {
  status: 'PENDING',
  listAmount: 1,
  discountAmount: 0,
  payableAmount: 1,
  coupon: null,
};
const schedule = {
  id: 1,
  performanceTitle: '공연',
  startsAt: '2027-01-01T10:00:00Z',
  performance: { id: 1, venueName: '오픈 스테이지' },
};
function response(data: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => data };
}
describe('예매 흐름', () => {
  beforeEach(() => {
    stream.state = 'open';
    stream.close.mockClear();
    stream.restart.mockClear();
    router.push.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((path: string) =>
        Promise.resolve(
          path.includes('/queues/')
            ? response({
                status: 'ADMITTED',
                admissionToken: 'opaque',
                expiresAt: '2099-01-01T00:00:00Z',
              })
            : response(null, 204),
        ),
      ),
    );
  });
  afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  async function openSeats(layout = seats) {
    render(<BookingFlow schedule={schedule} seats={layout} />);
    await screen.findByRole('heading', { name: '좌석 선택' });
    act(() =>
      stream.handlers.snapshot(
        {
          seats: layout.map((seat) => ({
            seatId: seat.seatId,
            status: 'AVAILABLE',
          })),
        },
        null,
      ),
    );
  }
  it('대기열이 적용되지 않아도 완료로 표시하고 좌석 선택을 현재 단계로 알린다', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      response({ status: 'NOT_REQUIRED' }) as Response,
    );
    render(<BookingFlow schedule={schedule} seats={seats} />);

    const progress = within(
      screen.getByRole('list', { name: '예매 진행 단계' }),
    );
    const steps = progress.getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      '대기열',
      '좌석 선택',
      '결제',
    ]);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('heading', { name: '공연' })).toBeVisible();
    // 흐름 머리글과 대기열 카드가 같은 공연 정보를 보여 준다.
    expect(screen.getAllByText('2027. 1. 1. 오후 7:00')).toHaveLength(2);
    expect(screen.getByText('오픈 스테이지')).toBeVisible();

    await screen.findByRole('heading', { name: '좌석 선택' });
    expect(screen.queryByRole('heading', { name: '대기열' })).toBeNull();
    expect(steps[0]).toHaveTextContent('대기열 완료');
    expect(steps[0]).not.toHaveAttribute('aria-current');
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
  });
  it('Strict Mode에서 화면을 열 때는 대기열을 유지하고 실제로 떠날 때 이탈한다', async () => {
    const { unmount } = render(
      <StrictMode>
        <BookingFlow schedule={schedule} seats={seats} />
      </StrictMode>,
    );
    await screen.findByRole('heading', { name: '좌석 선택' });
    const leave = ['/api/queues/1/entries/me', { method: 'DELETE' }];
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalledWith(...leave);
    unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(fetch).toHaveBeenCalledWith(...leave);
  });
  it('좌석은 4개까지만 선택하고 선점된 좌석을 선택에서 뺀다', async () => {
    await openSeats();
    for (let index = 1; index <= 5; index++)
      fireEvent.click(
        screen.getByRole('button', {
          name: `A구역 3열 ${index}번, R석 10,000원, 선택 가능`,
        }),
      );
    expect(
      screen.getByRole('button', {
        name: 'A구역 3열 5번, R석 10,000원, 선택 가능',
      }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '최대 4석까지 선택할 수 있어요.',
    );
    act(() => stream.handlers.seat({ seatIds: [1], status: 'HELD' }, '1-0'));
    expect(
      screen.getByRole('button', {
        name: 'A구역 3열 1번, R석 10,000원, 선점됨',
      }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent('A구역 3열 1번');
    expect(
      screen.getByRole('button', { name: /A구역 3열 2번.*내 선택/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
  it('다른 사용자가 선점한 좌석은 1.5초 동안만 강조한다', async () => {
    await openSeats();
    vi.useFakeTimers();
    const seat = () => screen.getByRole('button', { name: /A구역 3열 3번/ });

    act(() => stream.handlers.seat({ seatIds: [3], status: 'HELD' }, null));
    expect(seat()).toHaveClass('ring-warning');
    act(() => vi.advanceTimersByTime(1499));
    expect(seat()).toHaveClass('ring-warning');
    act(() => vi.advanceTimersByTime(1));

    expect(seat()).not.toHaveClass('ring-warning');
    vi.useRealTimers();
  });
  it('좌석을 고르고 풀 때 합계 알림 문구가 선택마다 한 번만 바뀐다', async () => {
    await openSeats();
    const live = document.querySelector<HTMLElement>('[aria-live="polite"]')!;
    const spoken = () =>
      Array.from(live.children)
        .filter((node) => node.getAttribute('aria-hidden') !== 'true')
        .map((node) => node.textContent)
        .join('');
    const changes: string[] = [];
    const observer = new MutationObserver(() => changes.push(spoken()));
    observer.observe(live, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    expect(spoken()).toBe('0석 선택, 합계 0원');

    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 1번.*선택 가능/ }),
    );
    await act(async () => {});
    expect(spoken()).toBe('1석 선택, 합계 10,000원');
    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 1번.*내 선택/ }),
    );
    await act(async () => {});
    observer.disconnect();

    expect(spoken()).toBe('0석 선택, 합계 0원');
    expect(changes.filter((text, i) => text !== changes[i - 1])).toEqual([
      '1석 선택, 합계 10,000원',
      '0석 선택, 합계 0원',
    ]);
    expect(
      screen.getByText('0원', { selector: '[aria-hidden]' }),
    ).toBeInTheDocument();
  });
  it('구역을 바꿔도 선택한 좌석과 합계를 유지한다', async () => {
    await openSeats([
      ...seats,
      { ...seats[0], seatId: 6, section: 'B', grade: 'VIP', price: 20000 },
    ]);
    const firstSeat = { name: /A구역 3열 1번.*선택 가능/ };
    fireEvent.click(screen.getByRole('button', firstSeat));
    fireEvent.click(screen.getByRole('tab', { name: /^B구역/ }));
    fireEvent.click(
      screen.getByRole('button', { name: /B구역 3열 1번.*선택 가능/ }),
    );
    expect(screen.getByText('30,000원')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: '선택한 좌석 보기 2 / 4석' }),
    );
    const summary = within(screen.getByRole('dialog', { name: '선택한 좌석' }));
    expect(summary.getByText('A구역 3열 1번')).toBeVisible();
    expect(summary.getByText('B구역 3열 1번')).toBeVisible();
    expect(summary.getByText('30,000원')).toBeVisible();
    fireEvent.click(
      summary.getByRole('button', { name: 'B구역 3열 1번 해제' }),
    );
    expect(summary.queryByText('B구역 3열 1번')).toBeNull();
    expect(summary.getByText('10,000원', { exact: true })).toBeVisible();
    fireEvent.click(summary.getByRole('button', { name: '닫기' }));
    fireEvent.click(screen.getByRole('tab', { name: /^A구역/ }));
    expect(
      screen.getByRole('button', { name: /A구역 3열 1번.*내 선택/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
  it('예매를 생성하면 결제 경로로 이동한다', async () => {
    vi.mocked(fetch).mockImplementation((path) => {
      const url = String(path);
      if (url.includes('/queues/'))
        return Promise.resolve(
          response({
            status: 'ADMITTED',
            admissionToken: 'opaque',
            expiresAt: '2099-01-01T00:00:00Z',
          }) as Response,
        );
      if (url === '/api/bookings')
        return Promise.resolve(
          response({
            bookingId: 4,
            serverTime: '2026-01-01T00:00:00Z',
            expiresAt: '2099-01-01T00:00:00Z',
            totalAmount: 10000,
            seats: [{ seatId: 1, label: 'A 3-1', price: 10000 }],
          }) as Response,
        );
      return Promise.resolve(response(null, 204) as Response);
    });
    await openSeats();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'A구역 3열 1번, R석 10,000원, 선택 가능',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '1석 예매하기' }));
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/bookings/4/payment'),
    );
    expect(screen.queryByRole('heading', { name: /^결제$/ })).toBeNull();
  });
  it('결제로 떠났다가 돌아오면 이전 선택 없이 대기열부터 다시 시작한다', async () => {
    // cacheComponents는 떠난 화면을 Activity로 숨겨 상태를 보존한다.
    const flow = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <BookingFlow schedule={schedule} seats={seats} />
      </Activity>
    );
    const { rerender } = render(flow('visible'));
    await screen.findByRole('heading', { name: '좌석 선택' });
    act(() =>
      stream.handlers.snapshot(
        {
          seats: seats.map((seat) => ({
            seatId: seat.seatId,
            status: 'AVAILABLE',
          })),
        },
        null,
      ),
    );
    vi.mocked(fetch).mockReturnValueOnce(new Promise<Response>(() => {}));
    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 1번.*선택 가능/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: '1석 예매하기' }));
    expect(
      screen.getByRole('button', { name: '좌석을 확보하고 있어요' }),
    ).toBeDisabled();

    rerender(flow('hidden'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(fetch).toHaveBeenCalledWith('/api/queues/1/entries/me', {
      method: 'DELETE',
    });
    vi.mocked(fetch).mockClear();
    rerender(flow('visible'));

    await screen.findByRole('heading', { name: '좌석 선택' });
    expect(fetch).toHaveBeenCalledWith(
      '/api/queues/1/entries',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(
      screen.queryByRole('button', { name: '좌석을 확보하고 있어요' }),
    ).toBeNull();
    expect(screen.getByText('선택한 좌석이 없어요.')).toBeVisible();
  });
  it('선점 응답에 포함된 좌석 이름을 알리고 남은 좌석은 새 멱등 키로 제출한다', async () => {
    await openSeats();
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        response({ code: 'SEAT_ALREADY_HELD', seatIds: [1] }, 409) as Response,
      )
      .mockResolvedValueOnce(response({ bookingId: 4 }) as Response);
    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 1번.*선택 가능/ }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 2번.*선택 가능/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: '2석 예매하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A구역 3열 1번');
    expect(
      screen.getByRole('button', { name: /A구역 3열 2번.*내 선택/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '1석 예매하기' }));
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/bookings/4/payment'),
    );
    const [first, second] = vi
      .mocked(fetch)
      .mock.calls.filter(([path]) => path === '/api/bookings')
      .map(([, request]) => JSON.parse(String(request?.body)));
    expect(first.seatIds).toEqual([1, 2]);
    expect(second.seatIds).toEqual([2]);
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });
  it('좌석 선점 중 세션이 만료되면 로그인 화면으로 한 번만 이동한다', async () => {
    await openSeats();
    vi.mocked(fetch).mockResolvedValueOnce(
      response({ code: 'SESSION_EXPIRED' }, 401) as Response,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 1번.*선택 가능/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: '1석 예매하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '로그인이 만료됐어요.',
    );
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/login');
  });
  it('대기열 등록 중 세션이 만료되면 로그인 화면으로 한 번만 이동한다', async () => {
    vi.mocked(fetch).mockResolvedValue(
      response({ code: 'SESSION_EXPIRED' }, 401) as Response,
    );
    render(<Queue schedule={schedule} onAdmitted={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '로그인이 만료됐어요.',
    );
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/login');
  });
  it('좌석 확보 중 중복 제출을 막고 같은 선택으로 재시도할 때 멱등 키를 유지한다', async () => {
    await openSeats();
    const firstRequest = Promise.withResolvers<Response>();
    vi.mocked(fetch)
      .mockReturnValueOnce(firstRequest.promise)
      .mockResolvedValueOnce(response({ bookingId: 4 }) as Response);

    expect(
      screen.getByRole('button', { name: '좌석을 선택해 주세요' }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole('button', { name: /A구역 3열 1번.*선택 가능/ }),
    );
    const submit = screen.getByRole('button', { name: '1석 예매하기' });
    fireEvent.click(submit);
    expect(
      screen.getByRole('button', { name: '좌석을 확보하고 있어요' }),
    ).toBeDisabled();
    fireEvent.click(submit);
    expect(
      vi.mocked(fetch).mock.calls.filter(([path]) => path === '/api/bookings'),
    ).toHaveLength(1);

    firstRequest.reject(new Error('연결 끊김'));
    await screen.findByRole('alert');
    fireEvent.click(submit);
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/bookings/4/payment'),
    );
    const requests = vi
      .mocked(fetch)
      .mock.calls.filter(([path]) => path === '/api/bookings');
    expect(requests).toHaveLength(2);
    expect(requests[1][1]?.body).toBe(requests[0][1]?.body);
  });
  it.each([
    {
      entry: {
        status: 'ADMITTED',
        admissionToken: 'opaque',
        expiresAt: '2099-01-01T00:00:00Z',
      },
      code: 'ADMISSION_TOKEN_INVALID',
    },
    { entry: { status: 'NOT_REQUIRED' }, code: 'ADMISSION_TOKEN_REQUIRED' },
  ])('$code 응답을 받으면 대기열 단계로 복귀한다', async ({ entry, code }) => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(response(entry) as Response)
      .mockImplementation((path) =>
        Promise.resolve(
          (String(path) === '/api/bookings'
            ? response({ code }, 403)
            : response({ status: 'WAITING', position: 2 })) as Response,
        ),
      );

    await openSeats();
    expect(screen.queryByRole('heading', { name: '대기열' })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'A구역 3열 1번, R석 10,000원, 선택 가능',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '1석 예매하기' }));
    const submit = vi
      .mocked(fetch)
      .mock.calls.find(([path]) => path === '/api/bookings');
    const body = String(submit?.[1]?.body);
    if (entry.status === 'NOT_REQUIRED')
      expect(body).not.toContain('admissionToken');
    expect(
      await screen.findByText('내 앞에 1명이 있어요', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    const message =
      code === 'ADMISSION_TOKEN_INVALID'
        ? '입장 시간이 지나 대기열로 돌아왔어요'
        : '입장이 필요해 대기열로 돌아왔어요';
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(screen.getByText(message)).toHaveAttribute('role', 'status');
  });
  it.each(['2000-01-01', '2090-01-01'])(
    '기기 시각이 %s여도 서버 기준 만료 경계에서 결제를 막고 안내한다',
    (deviceTime) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(deviceTime));
      const onReset = vi.fn();
      render(
        <Payment
          booking={{
            bookingId: 1,
            expiresAt: '2026-01-01T00:00:02Z',
            serverTime: '2026-01-01T00:00:00Z',

            totalAmount: 1,
            seats: [],
          }}
          initialAmount={initialAmount}
          onRequested={vi.fn()}
          onReset={onReset}
        />,
      );
      expect(screen.getByText('00:02')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled();
      act(() => vi.advanceTimersByTime(2000));
      expect(
        screen.getByRole('dialog', { name: '선점 시간이 끝났어요' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: '결제하기', hidden: true }),
      ).toBeDisabled();
      expect(onReset).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole('button', { name: '좌석 다시 선택하기' }),
      );
      expect(onReset).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    },
  );
  it('남은 시간을 mm:ss로 보이고 60초 이하에서 경고를 한 번만 알린다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    render(
      <Payment
        booking={{
          bookingId: 1,
          expiresAt: '2026-01-01T00:01:03Z',
          serverTime: '2026-01-01T00:00:00Z',

          totalAmount: 1,
          seats: [],
        }}
        initialAmount={initialAmount}
        onRequested={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByText('01:03')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuemax', '63');
    expect(bar).toHaveAttribute('aria-valuenow', '63');
    expect(screen.queryByText(/1분 남았어요/)).toBeNull();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText('01:00')).toBeInTheDocument();
    expect(screen.getAllByText(/1분 남았어요/)).toHaveLength(1);
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByText('00:50')).toBeInTheDocument();
    expect(screen.getAllByText(/1분 남았어요/)).toHaveLength(1);
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    vi.useRealTimers();
  });
  it('좌석 최초 연결과 단절 후 새 스냅샷을 기다리며 제출을 막는다', () => {
    stream.state = 'connecting';
    const props = {
      schedule,
      seats,
      admission: {
        admissionToken: 'opaque',
        expiresAt: '2099-01-01T00:00:00Z',
      },
      onBooking: vi.fn(),
      onReset: vi.fn(),
    };
    const view = render(<Seats {...props} />);
    const status = screen.getByText('좌석 현황을 확인하고 있어요.');
    expect(status).toHaveAttribute('role', 'status');
    stream.state = 'open';
    view.rerender(<Seats {...props} />);
    act(() =>
      stream.handlers.snapshot(
        { seats: [{ seatId: 1, status: 'AVAILABLE' }] },
        null,
      ),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'A구역 3열 1번, R석 10,000원, 선택 가능',
      }),
    );
    expect(screen.getByRole('button', { name: '1석 예매하기' })).toBeEnabled();
    expect(status).toHaveTextContent('실시간 좌석 현황');
    act(() => stream.onDisconnect());
    stream.state = 'reconnecting';
    view.rerender(<Seats {...props} />);
    expect(status).toHaveTextContent(
      '실시간 좌석 현황에 다시 연결하고 있어요.',
    );
    const selectedSeat = screen.getByRole('button', {
      name: /A구역 3열 1번.*내 선택/,
    });
    expect(selectedSeat).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(selectedSeat);
    expect(screen.getByRole('button', { name: '1석 예매하기' })).toBeDisabled();
    stream.state = 'open';
    view.rerender(<Seats {...props} />);
    expect(status).toHaveTextContent('좌석 현황을 확인하고 있어요.');
    expect(screen.getByRole('button', { name: '1석 예매하기' })).toBeDisabled();
    act(() =>
      stream.handlers.snapshot(
        { seats: [{ seatId: 1, status: 'AVAILABLE' }] },
        null,
      ),
    );
    expect(screen.getByRole('button', { name: '1석 예매하기' })).toBeEnabled();
    expect(status).toHaveTextContent('실시간 좌석 현황');
    stream.state = 'failed';
    view.rerender(<Seats {...props} />);
    expect(status).toHaveTextContent('실시간 좌석 현황을 연결하지 못했어요.');
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    expect(stream.restart).toHaveBeenCalledOnce();
  });
  it('대기열 연결 실패와 재연결 상태를 알린다', async () => {
    vi.mocked(fetch).mockResolvedValue(
      response({ status: 'WAITING', position: 2 }) as Response,
    );
    stream.state = 'connecting';
    const props = { schedule, onAdmitted: vi.fn() };
    const view = render(<Queue {...props} />);
    expect(
      await screen.findByText('대기열에 연결하고 있어요.'),
    ).toBeInTheDocument();
    stream.state = 'reconnecting';
    view.rerender(<Queue {...props} />);
    expect(screen.getByText(/순번이 오래되었을 수 있어요/)).toBeInTheDocument();
    stream.state = 'failed';
    view.rerender(<Queue {...props} />);
    expect(screen.getByText(/대기열 연결에 실패했어요/)).toBeInTheDocument();
    stream.state = 'open';
    view.rerender(<Queue {...props} />);
    expect(
      screen.queryByText(/대기열 연결에 실패했어요/),
    ).not.toBeInTheDocument();
  });
  it('재연결 전에 대기열 항목이 사라지면 다시 줄 서기를 안내한다', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        response({ status: 'WAITING', position: 2 }) as Response,
      )
      .mockResolvedValueOnce(
        response({ code: 'QUEUE_ENTRY_NOT_FOUND' }, 404) as Response,
      );
    stream.state = 'reconnecting';
    render(<Queue schedule={schedule} onAdmitted={vi.fn()} />);
    await screen.findByText(/대기열에 다시 연결하고 있어요/);
    await act(() => stream.beforeReconnect(new AbortController().signal));
    expect(fetch).toHaveBeenLastCalledWith('/api/queues/1/entries/me', {
      method: 'GET',
    });
    expect(stream.close).toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: '다시 줄 서기' }),
    ).toBeInTheDocument();
  });

  it('재연결 전에 이미 입장했다면 스트림을 닫고 좌석 선택으로 진행한다', async () => {
    const admission = {
      admissionToken: 'opaque',
      expiresAt: '2099-01-01T00:00:00Z',
    };
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        response({ status: 'WAITING', position: 2 }) as Response,
      )
      .mockResolvedValueOnce(
        response({ status: 'ADMITTED', ...admission }) as Response,
      );
    stream.state = 'reconnecting';
    const onAdmitted = vi.fn();
    render(<Queue schedule={schedule} onAdmitted={onAdmitted} />);
    await screen.findByText(/대기열에 다시 연결하고 있어요/);
    await act(() => stream.beforeReconnect(new AbortController().signal));
    expect(stream.close).toHaveBeenCalled();
    expect(onAdmitted).toHaveBeenCalledWith(admission);
  });
  it('제외된 뒤 다시 줄 서기를 누르면 다시 등록하고 확인 중 상태로 돌아간다', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        response({ status: 'WAITING', position: 2 }) as Response,
      )
      .mockResolvedValueOnce(
        response({ code: 'QUEUE_ENTRY_NOT_FOUND' }, 404) as Response,
      )
      .mockResolvedValueOnce(
        response({ status: 'WAITING', position: 3 }) as Response,
      );
    stream.state = 'reconnecting';
    render(<Queue schedule={schedule} onAdmitted={vi.fn()} />);
    await screen.findByText(/대기열에 다시 연결하고 있어요/);
    await act(() => stream.beforeReconnect(new AbortController().signal));
    expect(screen.getByText('대기열에서 제외되었어요.')).toBeInTheDocument();
    expect(
      screen.queryByText('입장을 확인하고 있어요.'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/대기열에 다시 연결하고 있어요/),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '다시 줄 서기' }));

    expect(screen.getByText('입장을 확인하고 있어요.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '다시 줄 서기' }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText('내 앞에 2명이 있어요', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText('입장을 확인하고 있어요.')).toBeNull();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(
          ([path, init]) =>
            path === '/api/queues/1/entries' &&
            (init as RequestInit).method === 'POST',
        ),
    ).toHaveLength(2);
  });
  it('대기열 등록에 실패하면 확인 중 표시를 거두고 오류만 알린다', async () => {
    vi.mocked(fetch).mockResolvedValue(response({}, 500) as Response);
    render(<Queue schedule={schedule} onAdmitted={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '요청을 처리하지 못했어요. 다시 시도해 주세요.',
    );
    expect(screen.queryByText('입장을 확인하고 있어요.')).toBeNull();
    expect(screen.queryByText('대기열에서 제외되었어요.')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });
  it('순번 화면은 등록 뒤 1.6초가 지나야 보이고 안내 문구는 10초마다 갱신한다', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          response({ status: 'WAITING', position: 5 }) as Response,
        )
        .mockResolvedValueOnce(
          response({ status: 'WAITING', position: 3 }) as Response,
        );
      stream.state = 'open';
      const view = render(<Queue schedule={schedule} onAdmitted={vi.fn()} />);
      const announcement = view.container.querySelector('p.sr-only');
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByText('입장을 확인하고 있어요.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: '대기열' })).toBeNull();
      expect(announcement).toHaveTextContent('');

      await act(() => vi.advanceTimersByTimeAsync(1599));
      expect(screen.queryByRole('heading', { name: '대기열' })).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(
        screen.getByRole('heading', { name: '대기열' }),
      ).toBeInTheDocument();
      expect(screen.queryByText('입장을 확인하고 있어요.')).toBeNull();
      expect(announcement).toHaveTextContent(
        '현재 대기 순번은 5번이에요. 내 앞에 4명이 있어요.',
      );

      await act(() => stream.beforeReconnect(new AbortController().signal));
      expect(screen.getByTestId('queue-position')).toHaveTextContent('3');
      expect(announcement).toHaveTextContent('현재 대기 순번은 5번이에요.');
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(announcement).toHaveTextContent(
        '현재 대기 순번은 3번이에요. 내 앞에 2명이 있어요.',
      );
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
  it('앞 인원과 진행 바 값을 계산한다', () => {
    expect(aheadOf(1)).toBe(0);
    expect(aheadOf(20)).toBe(19);
    expect(aheadOf(0)).toBe(0);
    expect(progressOf(20, 20)).toBe(0);
    expect(progressOf(20, 10)).toBe(53);
    expect(progressOf(20, 1)).toBe(100);
    expect(progressOf(1, 1)).toBe(100);
    expect(progressOf(10, 15)).toBe(0);
  });
  it('순번 화면에 앞 인원·안내·연결 상태를 보여 준다', async () => {
    vi.mocked(fetch).mockResolvedValue(
      response({ status: 'WAITING', position: 5 }) as Response,
    );
    stream.state = 'open';
    const props = { schedule, onAdmitted: vi.fn() };
    const view = render(<Queue {...props} />);
    expect(
      await screen.findByText('내 앞에 4명이 있어요', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('queue-position')).toHaveTextContent('5');
    expect(screen.getByText('연결됨')).toBeInTheDocument();
    expect(screen.getByText(/새로고침하면 순번이 뒤로 밀릴 수 있어요/));
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
    stream.state = 'reconnecting';
    view.rerender(<Queue {...props} />);
    expect(screen.getByText('다시 연결 중')).toBeInTheDocument();
  });
});
