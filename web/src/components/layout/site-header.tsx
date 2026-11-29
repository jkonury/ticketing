import { Suspense } from 'react';
import Link from 'next/link';
import { logoutAction } from '@/features/auth/actions';
import { siteConfig } from '@/lib/site';
import { getCurrentUser } from '@/server/auth/current-user';
import { HeaderNav } from './header-nav';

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
    <header className="site-header sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-280 items-center justify-between gap-4 px-4 md:h-16 md:px-6">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 rounded-control no-underline hover:no-underline"
        >
          <span className="text-heading font-extrabold text-brand">
            {siteConfig.name}
          </span>
          <span className="text-caption font-bold tracking-wide text-fg-muted">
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
