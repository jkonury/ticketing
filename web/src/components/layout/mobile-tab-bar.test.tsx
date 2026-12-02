import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileTabBar } from './mobile-tab-bar';

const pathname = vi.hoisted(() => ({ value: '/my' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }));

afterEach(() => {
  cleanup();
  pathname.value = '/my';
});

const noop = () => {};

describe('MobileTabBar', () => {
  it('관람객은 공연·내 예매·계정 탭을 보고 현재 위치를 알린다', async () => {
    const user = userEvent.setup();
    render(
      <MobileTabBar
        user={{ name: '홍길동', role: 'USER' }}
        logoutAction={noop}
      />,
    );
    const bar = within(screen.getByRole('navigation', { name: '하단 메뉴' }));
    expect(bar.getByRole('link', { name: '공연' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(bar.getByRole('link', { name: '내 예매' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(bar.getByRole('button', { name: '계정' }));
    expect(screen.getByRole('dialog', { name: '계정 메뉴' })).toBeVisible();
  });

  it('주최자에게는 내 예매 탭을 숨긴다', () => {
    render(
      <MobileTabBar
        user={{ name: '담당자', role: 'ORGANIZER' }}
        logoutAction={noop}
      />,
    );
    expect(
      screen.queryByRole('link', { name: '내 예매' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '계정' })).toBeVisible();
  });

  it('비로그인과 예매 흐름 화면에서는 탭 막대를 숨긴다', () => {
    const { rerender } = render(
      <MobileTabBar user={null} logoutAction={noop} />,
    );
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    pathname.value = '/booking/12';
    rerender(
      <MobileTabBar
        user={{ name: '홍길동', role: 'USER' }}
        logoutAction={noop}
      />,
    );
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    pathname.value = '/bookings/3/payment';
    rerender(
      <MobileTabBar
        user={{ name: '홍길동', role: 'USER' }}
        logoutAction={noop}
      />,
    );
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
