export type HeaderRole = 'USER' | 'ORGANIZER' | 'ADMIN';

export interface NavLink {
  href: string;
  label: string;
}

const linksByRole: Record<
  HeaderRole,
  { bookings?: NavLink; account: readonly NavLink[] }
> = {
  USER: {
    bookings: { href: '/my', label: '내 예매' },
    account: [{ href: '/coupons', label: '쿠폰' }],
  },
  ADMIN: { account: [{ href: '/admin', label: '관리자' }] },
  ORGANIZER: {
    account: [
      { href: '/organizer', label: '주최자 대시보드' },
      { href: '/organizer/new', label: '공연 등록' },
    ],
  },
};

const roleBadgeLabels: Partial<Record<HeaderRole, string>> = {
  ORGANIZER: '주최자',
  ADMIN: '관리자',
};

export function navLinksFor(role: HeaderRole) {
  return linksByRole[role];
}

export function roleBadgeLabel(role: HeaderRole): string | undefined {
  return roleBadgeLabels[role];
}
