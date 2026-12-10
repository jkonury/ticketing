import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaimList, type ClaimableCoupon } from './claim-list';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const coupon: ClaimableCoupon = {
  id: 5,
  name: '신규 가입 쿠폰',
  discountType: 'FIXED',
  discountValue: 3000,
  minOrderAmount: 0,
  validUntil: '2099-01-01T00:00:00Z',
  claimed: false,
};

describe('쿠폰 받기', () => {
  beforeEach(() => router.push.mockClear());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function claim(code: string, status: number) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ code }, { status })),
    );
    render(<ClaimList coupons={[coupon]} />);
    fireEvent.click(screen.getByRole('button', { name: '받기' }));
    await screen.findByRole('alert');
  }

  it('받기에 성공하면 받음으로 바꾼다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );
    render(<ClaimList coupons={[coupon]} />);

    fireEvent.click(screen.getByRole('button', { name: '받기' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '받음' })).toBeDisabled(),
    );
    expect(fetch).toHaveBeenCalledWith('/api/coupons/5/claims', {
      method: 'POST',
    });
  });

  it('세션이 만료되면 로그인 화면으로 한 번만 이동한다', async () => {
    await claim('SESSION_EXPIRED', 401);

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(screen.getByRole('alert')).toHaveTextContent('로그인이 만료됐어요.');
    expect(screen.getByRole('button', { name: '받기' })).toBeEnabled();
  });

  it('이미 받은 쿠폰이면 받음으로 바꾸고 안내한다', async () => {
    await claim('COUPON_ALREADY_CLAIMED', 409);

    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '받음' })).toBeDisabled();
  });
});
