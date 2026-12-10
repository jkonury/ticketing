import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingAmount } from '@/lib/booking-contract';
import { Payment } from './payment';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

function response(data: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => data };
}
const booking = {
  bookingId: 1,
  expiresAt: '2099-01-01T00:00:00Z',
  serverTime: '2098-12-31T23:00:00Z',

  totalAmount: 10000,
  seats: [],
};
const coupons = [
  {
    id: 7,
    status: 'ISSUED',
    definition: {
      name: '1000원 쿠폰',
      validFrom: '2000-01-01T00:00:00Z',
      validUntil: '2099-01-01T00:00:00Z',
      performanceId: null,
    },
  },
];
const plain: BookingAmount = {
  status: 'PENDING',
  listAmount: 10000,
  discountAmount: 0,
  payableAmount: 10000,
  coupon: null,
};
const reserving: BookingAmount = {
  ...plain,
  coupon: { issuedCouponId: 7, state: 'RESERVING' },
};
const reserved: BookingAmount = {
  ...plain,
  discountAmount: 1000,
  payableAmount: 9000,
  coupon: { issuedCouponId: 7, state: 'RESERVED', discountAmount: 1000 },
};
function setup(result: unknown) {
  let polled = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((path: string, init?: { method?: string }) => {
      if (path === '/api/me/coupons') return Promise.resolve(response(coupons));
      if (init?.method === 'PUT') return Promise.resolve(response(reserving));
      polled += 1;
      return Promise.resolve(response(polled < 2 ? reserving : result));
    }),
  );
  render(
    <Payment
      booking={booking}
      initialAmount={plain}
      onRequested={vi.fn()}
      onReset={vi.fn()}
    />,
  );
}
async function apply() {
  fireEvent.click(await screen.findByRole('radio', { name: '1000원 쿠폰' }));
}
describe('결제 화면 쿠폰', () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  it('결제 화면에 다시 들어오면 적용한 쿠폰과 할인 금액을 바로 표시한다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(
      <Payment
        booking={booking}
        initialAmount={reserved}
        onRequested={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByText('쿠폰 적용됨: -1,000원')).toBeInTheDocument();
    expect(screen.getByTestId('payable-amount')).toHaveTextContent('9,000원');
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  });

  it('쿠폰 예약 중 결제 화면에 다시 들어오면 쿠폰 적용 결과를 조회한다', async () => {
    const fetch = vi.fn((path: string) =>
      Promise.resolve(response(path === '/api/me/coupons' ? [] : reserved)),
    );
    vi.stubGlobal('fetch', fetch);
    render(
      <Payment
        booking={booking}
        initialAmount={reserving}
        onRequested={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '결제하기' })).toBeDisabled();

    expect(
      await screen.findByText('쿠폰 적용됨: -1,000원', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/bookings/1', { method: 'GET' });
    expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled();
  });

  it('적용 후 RESERVING 동안 결제를 막고 RESERVED가 되면 결제 금액을 보여 준다', async () => {
    setup(reserved);
    await apply();
    expect(
      await screen.findByText('쿠폰을 적용하고 있어요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '결제하기' })).toBeDisabled();
    expect(
      await screen.findByText('쿠폰 적용됨: -1,000원', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('payable-amount')).toHaveTextContent('9,000원');
    expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled();
  });
  it('REJECTED면 사유를 보여 주고 정가로 결제할 수 있다', async () => {
    setup({
      ...plain,
      coupon: {
        issuedCouponId: 7,
        state: 'REJECTED',
        rejectReason: 'BELOW_MIN_ORDER_AMOUNT',
      },
    });
    await apply();
    expect(
      await screen.findByText(
        /최소 주문 금액에 못 미쳐요/,
        {},
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId('payable-amount')).toHaveTextContent('10,000원');
    expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled();
  });

  it('결과 조회 중 쿠폰을 해제하면 늦은 조회 응답이 와도 정가로 결제할 수 있다', async () => {
    const poll = Promise.withResolvers<ReturnType<typeof response>>();
    const fetch = vi.fn((path: string, init?: { method?: string }) => {
      if (path === '/api/me/coupons') return Promise.resolve(response(coupons));
      if (init?.method === 'PUT') return Promise.resolve(response(reserving));
      if (init?.method === 'DELETE') {
        return Promise.resolve(response(plain));
      }
      return poll.promise;
    });
    vi.stubGlobal('fetch', fetch);
    render(
      <Payment
        booking={booking}
        initialAmount={plain}
        onRequested={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    await apply();
    await waitFor(
      () =>
        expect(fetch).toHaveBeenCalledWith('/api/bookings/1', {
          method: 'GET',
        }),
      { timeout: 3000 },
    );
    const remove = screen.getByRole('radio', { name: '쿠폰 사용 안 함' });
    expect(remove).toBeEnabled();
    expect(screen.getByRole('radio', { name: '1000원 쿠폰' })).toBeDisabled();
    fireEvent.click(remove);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled(),
    );

    await act(async () => {
      poll.resolve(response(reserved));
    });
    expect(
      screen.getByRole('radio', { name: '쿠폰 사용 안 함' }),
    ).toBeChecked();
    expect(screen.getByTestId('payable-amount')).toHaveTextContent('10,000원');
    expect(screen.getByRole('button', { name: '결제하기' })).toBeEnabled();
  });

  it('적용 요청이 실패하면 이전 선택(사용 안 함)으로 돌아간다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: { method?: string }) =>
        Promise.resolve(
          path === '/api/me/coupons'
            ? response(coupons)
            : init?.method === 'PUT'
              ? response({ code: 'X' }, 500)
              : response({}),
        ),
      ),
    );
    render(
      <Payment
        booking={booking}
        initialAmount={plain}
        onRequested={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('radio', { name: '1000원 쿠폰' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: '쿠폰 사용 안 함' }),
    ).toBeChecked();
    expect(
      screen.getByRole('radio', { name: '1000원 쿠폰' }),
    ).not.toBeChecked();
  });

  it('요청 중에는 선택을 바꿀 수 없다', async () => {
    const put = Promise.withResolvers<ReturnType<typeof response>>();
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: { method?: string }) =>
        path === '/api/me/coupons'
          ? Promise.resolve(response(coupons))
          : init?.method === 'PUT'
            ? put.promise
            : Promise.resolve(response({})),
      ),
    );
    render(
      <Payment
        booking={booking}
        initialAmount={plain}
        onRequested={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('radio', { name: '1000원 쿠폰' }));
    expect(screen.getByRole('radio', { name: '1000원 쿠폰' })).toBeChecked();
    expect(
      screen.getByRole('radio', { name: '쿠폰 사용 안 함' }),
    ).toBeDisabled();
    await act(async () => put.resolve(response(plain)));
  });

  describe('쿠폰 목록 3상태', () => {
    it('불러오는 중에는 스켈레톤만 보이고 없음 문구를 보이지 않는다', async () => {
      const pending = Promise.withResolvers<ReturnType<typeof response>>();
      vi.stubGlobal(
        'fetch',
        vi.fn(() => pending.promise),
      );
      render(
        <Payment
          booking={booking}
          initialAmount={plain}
          onRequested={vi.fn()}
          onReset={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('status', { name: '쿠폰을 불러오는 중이에요' }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/사용할 수 있는 쿠폰이 없어요/)).toBeNull();
      await act(async () => pending.resolve(response([])));
      expect(
        await screen.findByText('사용할 수 있는 쿠폰이 없어요'),
      ).toBeInTheDocument();
    });
    it('조회에 실패하면 오류와 다시 시도를 보이고 다시 시도로 복구한다', async () => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(response({ code: 'X' }, 500))
        .mockResolvedValueOnce(response(coupons));
      vi.stubGlobal('fetch', fetch);
      render(
        <Payment
          booking={booking}
          initialAmount={plain}
          onRequested={vi.fn()}
          onReset={vi.fn()}
        />,
      );
      expect(
        await screen.findByText('쿠폰을 불러오지 못했어요'),
      ).toBeInTheDocument();
      expect(screen.queryByText(/사용할 수 있는 쿠폰이 없어요/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
      expect(
        await screen.findByRole('radiogroup', { name: '쿠폰 선택' }),
      ).toBeInTheDocument();
    });
  });
});
