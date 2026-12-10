import { Suspense } from 'react';
import Link from 'next/link';
import { logoutAction } from '@/features/auth/actions';
import { siteConfig } from '@/lib/site';
import { getCurrentUser } from '@/server/auth/current-user';
import { HeaderNav } from './header-nav';
import { MobileTabBar } from './mobile-tab-bar';

async function HeaderUser() {
  const user = await getCurrentUser();
  return (
    <HeaderNav
      user={user ? { name: user.name, role: user.role } : null}
      logoutAction={logoutAction}
    />
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 h-(--header-height) border-b border-line bg-surface/95 backdrop-blur-md hero:absolute hero:inset-x-0 hero:border-transparent hero:bg-transparent hero:backdrop-blur-none">
      <div className="mx-auto flex h-full max-w-page items-center justify-between gap-2 px-4 sm:gap-4 md:px-6">
        <Link
          href="/"
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-control no-underline hover:no-underline"
        >
          <span className="text-heading font-extrabold text-brand hero:text-on-ink">
            {siteConfig.name}
          </span>
          <span className="hidden text-caption font-bold tracking-wide text-fg-muted sm:inline">
            {siteConfig.englishName}
          </span>
          <span className="sr-only">홈</span>
        </Link>
        <Suspense fallback={<div className="h-11 w-24" aria-hidden="true" />}>
          <HeaderUser />
        </Suspense>
      </div>
    </header>
  );
}

async function TabBarUser() {
  const user = await getCurrentUser();
  return (
    <MobileTabBar
      user={user ? { name: user.name, role: user.role } : null}
      logoutAction={logoutAction}
    />
  );
}

export function SiteTabBar() {
  return (
    <Suspense fallback={null}>
      <TabBarUser />
    </Suspense>
  );
}
