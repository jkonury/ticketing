import type { ReactNode } from 'react';
import Link from 'next/link';
import { Page, PageHeader } from '@/components/layout/page';
import { ForbiddenError, requireAdmin } from '@/server/auth/require-admin';

const adminLinks = [
  { href: '/admin', label: '개요' },
  { href: '/admin/members', label: '회원' },
  { href: '/admin/performances', label: '공연' },
  { href: '/admin/bookings', label: '예매' },
  { href: '/admin/settlements', label: '정산' },
  { href: '/admin/sales', label: '판매 통계' },
  { href: '/admin/coupons', label: '쿠폰' },
  { href: '/admin/audit-logs', label: '감사 로그' },
];

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof ForbiddenError)
      return (
        <Page>
          <PageHeader title="접근 권한이 없습니다 (403)" />
        </Page>
      );
    throw error;
  }
  return (
    <>
      <nav
        aria-label="관리자 메뉴"
        className="mx-auto w-full max-w-page px-4 pt-4 md:px-6"
      >
        <div className="flex flex-wrap gap-x-1 border-b border-line md:gap-x-4">
          {adminLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-11 min-w-11 flex-auto items-center justify-center rounded-control px-1 text-caption font-semibold text-fg-muted no-underline hover:text-brand hover:no-underline md:flex-none md:px-3 md:text-body"
            >
              {label}
            </Link>
          ))}
        </div>
      </nav>
      {children}
    </>
  );
}
