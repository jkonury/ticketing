'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SheetClose, SheetContent } from '@/components/ui/sheet';
import { cx } from '@/lib/cx';
import { navLinksFor, roleBadgeLabel, type HeaderRole } from './nav-links';

export interface AccountUser {
  name: string;
  role: HeaderRole;
}

export function accountLinkClassName(active: boolean) {
  return cx(
    'inline-flex min-h-11 items-center rounded-control px-1.5 text-caption font-semibold whitespace-nowrap no-underline hover:bg-canvas hover:no-underline sm:px-3 sm:text-body',
    active ? 'bg-brand-soft text-brand-strong' : 'text-fg',
  );
}

/** 헤더의 계정 버튼과 모바일 하단 탭 막대가 함께 여는 계정 시트 본문. */
export function AccountSheetContent({
  user,
  pathname,
  logoutAction,
}: {
  user: AccountUser;
  pathname: string;
  logoutAction: () => void | Promise<void>;
}) {
  const links = navLinksFor(user.role);
  const badge = roleBadgeLabel(user.role);
  return (
    <SheetContent title="계정 메뉴" side="right">
      <div className="flex items-start gap-2 border-b border-line pb-4">
        <span className="min-w-0 font-semibold wrap-anywhere">{user.name}</span>
        {badge && <Badge tone="brand">{badge}</Badge>}
      </div>
      <nav aria-label="계정 링크" className="flex flex-col gap-1">
        {links.account.map((link) => (
          <SheetClose asChild key={link.href}>
            <Link
              href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}
              className={accountLinkClassName(pathname === link.href)}
            >
              {link.label}
            </Link>
          </SheetClose>
        ))}
      </nav>
      <form action={logoutAction} className="mt-auto border-t border-line pt-3">
        <Button
          type="submit"
          variant="ghost"
          fullWidth
          className="text-fg-muted"
        >
          로그아웃
        </Button>
      </form>
    </SheetContent>
  );
}
