'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, CircleUserRound } from 'lucide-react';
import { Button, buttonClassName } from '@/components/ui/button';
import { Sheet, SheetTrigger } from '@/components/ui/sheet';
import { cx } from '@/lib/cx';
import { AccountSheetContent } from './account-sheet';
import { navLinksFor, type HeaderRole } from './nav-links';

export interface HeaderNavUser {
  name: string;
  role: HeaderRole;
}

export interface HeaderNavProps {
  user: HeaderNavUser | null;
  /** 로그아웃 form action. 서버 액션을 서버 컴포넌트에서 받는다. */
  logoutAction: () => void | Promise<void>;
}

function linkClassName(active: boolean) {
  return cx(
    'inline-flex min-h-11 items-center rounded-control px-1.5 text-caption font-semibold whitespace-nowrap no-underline hover:no-underline sm:px-3 sm:text-body',
    'hover:bg-canvas hero:text-on-ink hero:hover:bg-on-ink/10',
    active
      ? 'bg-brand-soft text-brand-strong hero:bg-on-ink/15 hero:text-on-ink'
      : 'text-fg',
  );
}

export function HeaderNav({ user, logoutAction }: HeaderNavProps) {
  const pathname = usePathname();
  const links = user ? navLinksFor(user.role) : null;
  const current = (href: string) => (pathname === href ? 'page' : undefined);

  return (
    <nav
      aria-label="주 메뉴"
      className="flex shrink-0 items-center gap-1 sm:gap-3"
    >
      <Link
        href="/#performances"
        aria-current={current('/')}
        className={linkClassName(pathname === '/')}
      >
        공연 목록
      </Link>
      {links?.bookings && (
        <Link
          href={links.bookings.href}
          aria-current={current(links.bookings.href)}
          className={linkClassName(pathname === links.bookings.href)}
        >
          {links.bookings.label}
        </Link>
      )}
      {user && links ? (
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              aria-label="계정 메뉴"
              className="min-w-11 px-2! hero:text-on-ink! hero:hover:bg-on-ink/10! sm:px-3!"
            >
              <CircleUserRound aria-hidden="true" className="size-5 shrink-0" />
              <span className="hidden text-fg hero:text-on-ink sm:block">
                계정 메뉴
              </span>
              <ChevronDown
                aria-hidden="true"
                className="hidden size-4 sm:block"
              />
            </Button>
          </SheetTrigger>
          <AccountSheetContent
            user={user}
            pathname={pathname}
            logoutAction={logoutAction}
          />
        </Sheet>
      ) : (
        <Link
          href="/login"
          className={cx(
            buttonClassName({ variant: 'secondary' }),
            'px-3! text-caption! whitespace-nowrap sm:px-5! sm:text-body!',
          )}
        >
          로그인
        </Link>
      )}
    </nav>
  );
}
