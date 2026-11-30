import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeaderNav } from './header-nav';

vi.mock('next/navigation', () => ({ usePathname: () => '/my' }));

afterEach(cleanup);

const noop = () => {};

describe('HeaderNav', () => {
  it('관람객은 헤더에서 공연 목록과 내 예매로 이동하고 계정 메뉴에서 쿠폰을 본다', async () => {
    const user = userEvent.setup();
    render(
      <HeaderNav user={{ name: '홍길동', role: 'USER' }} logoutAction={noop} />,
    );
    expect(screen.getByRole('link', { name: '공연 목록' })).toHaveAttribute(
      'href',
      '/#performances',
    );
    const bookings = screen.getByRole('link', { name: '내 예매' });
    expect(bookings).toHaveAttribute('aria-current', 'page');
    expect(bookings).toHaveAttribute('href', '/my');
    expect(
      screen.queryByRole('link', { name: '쿠폰' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '로그아웃' }),
    ).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: '계정 메뉴' });
    await user.click(trigger);
    const dialog = within(screen.getByRole('dialog', { name: '계정 메뉴' }));
    expect(dialog.getByRole('button', { name: '로그아웃' })).toBeVisible();
    expect(
      dialog.queryByRole('link', { name: '관리자' }),
    ).not.toBeInTheDocument();
    expect(
      dialog.queryByRole('link', { name: '공연 등록' }),
    ).not.toBeInTheDocument();

    await user.click(dialog.getByRole('link', { name: '쿠폰' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it.each([
    ['ORGANIZER', '주최자', '공연 등록', '/organizer/new', '관리자'],
    ['ADMIN', '관리자', '관리자', '/admin', '공연 등록'],
  ] as const)(
    '%s의 계정 메뉴에 해당 역할 링크와 배지를 표시한다',
    async (role, badge, label, href, otherLabel) => {
      const user = userEvent.setup();
      render(<HeaderNav user={{ name: '담당자', role }} logoutAction={noop} />);
      expect(
        screen.queryByRole('link', { name: '내 예매' }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '계정 메뉴' }));
      const dialog = within(screen.getByRole('dialog', { name: '계정 메뉴' }));
      expect(dialog.getByText(badge, { selector: 'span' })).toBeVisible();
      expect(dialog.getByRole('link', { name: label })).toHaveAttribute(
        'href',
        href,
      );
      expect(
        dialog.queryByRole('link', { name: otherLabel }),
      ).not.toBeInTheDocument();
      expect(
        dialog.queryByRole('link', { name: '쿠폰' }),
      ).not.toBeInTheDocument();
    },
  );

  it('비로그인은 공연 목록과 로그인에 접근한다', () => {
    render(<HeaderNav user={null} logoutAction={noop} />);
    expect(screen.getByRole('link', { name: '공연 목록' })).toBeVisible();
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: '계정 메뉴' }),
    ).not.toBeInTheDocument();
  });
});
