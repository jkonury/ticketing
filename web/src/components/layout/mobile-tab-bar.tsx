'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleUserRound, Home, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Sheet, SheetTrigger } from '@/components/ui/sheet';
import { cx } from '@/lib/cx';
import { AccountSheetContent, type AccountUser } from './account-sheet';
import { hidesTabBar, navLinksFor } from './nav-links';

const tabClassName = (active: boolean) =>
  cx(
    'flex min-h-11 flex-col items-center justify-center gap-0.5 text-caption leading-none font-semibold no-underline hover:no-underline',
    active ? 'text-brand' : 'text-fg-muted',
  );

function Tab({
  href,
  active,
  icon,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={tabClassName(active)}
    >
      {icon}
      {children}
    </Link>
  );
}

/** 모바일(md 미만) 하단 탭 막대. 로그인한 사용자에게만 보인다. */
export function MobileTabBar({
  user,
  logoutAction,
}: {
  user: AccountUser | null;
  logoutAction: () => void | Promise<void>;
}) {
  const pathname = usePathname();
  if (!user || hidesTabBar(pathname)) return null;
  const bookings = navLinksFor(user.role).bookings;
  const icon = 'size-5.5';
  return (
    <>
      {/* 고정 막대가 본문 마지막 요소를 가리지 않도록 같은 높이의 자리를 둔다. */}
      <div
        aria-hidden="true"
        className="h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden"
      />
      <nav
        aria-label="하단 메뉴"
        className="fixed inset-x-0 bottom-0 z-30 grid h-[calc(4rem+env(safe-area-inset-bottom))] auto-cols-fr grid-flow-col border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <Tab
          href="/#performances"
          active={pathname === '/'}
          icon={<Home aria-hidden="true" className={icon} />}
        >
          공연
        </Tab>
        {bookings && (
          <Tab
            href={bookings.href}
            active={pathname === bookings.href}
            icon={<Ticket aria-hidden="true" className={icon} />}
          >
            {bookings.label}
          </Tab>
        )}
        <Sheet>
          <SheetTrigger asChild>
            <button type="button" className={tabClassName(false)}>
              <CircleUserRound aria-hidden="true" className={icon} />
              계정
            </button>
          </SheetTrigger>
          <AccountSheetContent
            user={user}
            pathname={pathname}
            logoutAction={logoutAction}
          />
        </Sheet>
      </nav>
    </>
  );
}
