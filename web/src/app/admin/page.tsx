import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { Page, PageHeader } from '@/components/layout/page';
import { RouteLoading } from '@/components/route-loading';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InlineError } from '@/components/ui/feedback';
import { bookingStatuses } from '@/features/admin/booking-status';
import { formatSeoul } from '@/lib/datetime';
import type { Section } from '@/lib/section';
import { getAdminDashboard } from '@/server/aggregate/admin-dashboard';
import { withSessionRedirect } from '@/server/auth/require-user';
import { env } from '@/server/env';
import { formatWon } from '@/lib/money';

export default function Route() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  await connection();
  const dashboard = await withSessionRedirect(getAdminDashboard);
  return (
    <Page>
      <PageHeader
        title="관리자 개요"
        actions={
          env.GRAFANA_OVERVIEW_URL && (
            <a
              href={env.GRAFANA_OVERVIEW_URL}
              className={buttonClassName({ variant: 'secondary' })}
            >
              Grafana 대시보드
            </a>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DashboardCard title="공연 현황" section={dashboard.performances}>
          {(counts) => (
            <Metrics
              items={[
                ['판매 중', counts.ACTIVE, '/admin/performances?status=ACTIVE'],
                [
                  '판매 중지',
                  counts.SUSPENDED,
                  '/admin/performances?status=SUSPENDED',
                ],
                [
                  '공연 취소',
                  counts.CANCELLED,
                  '/admin/performances?status=CANCELLED',
                ],
              ]}
            />
          )}
        </DashboardCard>
        <DashboardCard title="회원 현황" section={dashboard.members}>
          {(counts) => (
            <Metrics
              items={[
                ['이용 가능', counts.ACTIVE, '/admin/members?status=ACTIVE'],
                [
                  '이용 정지',
                  counts.SUSPENDED,
                  '/admin/members?status=SUSPENDED',
                ],
              ]}
            />
          )}
        </DashboardCard>
        <DashboardCard
          title="오늘 생성된 예매"
          date={dashboard.today}
          section={dashboard.bookings}
        >
          {(counts) => (
            <Metrics
              items={[
                [bookingStatuses.PENDING.label, counts.PENDING],
                [bookingStatuses.CONFIRMED.label, counts.CONFIRMED],
                [bookingStatuses.EXPIRED.label, counts.EXPIRED],
                [bookingStatuses.CANCELLED.label, counts.CANCELLED],
              ]}
            />
          )}
        </DashboardCard>
        <DashboardCard
          title="전일 정산"
          date={dashboard.yesterday}
          section={dashboard.settlement}
          footer={
            <Link
              href={`/admin/settlements?from=${dashboard.yesterday}&to=${dashboard.yesterday}`}
            >
              정산 상세
            </Link>
          }
        >
          {(totals) => (
            <Metrics
              items={[
                [
                  '판매',
                  `${totals.saleCount.toLocaleString('ko-KR')}건 · ${formatWon(totals.saleAmount)}`,
                ],
                [
                  '환불',
                  `${totals.refundCount.toLocaleString('ko-KR')}건 · ${formatWon(totals.refundAmount)}`,
                ],
                ['순매출', formatWon(totals.netAmount)],
                ['수수료', formatWon(totals.feeAmount)],
                ['지급액', formatWon(totals.payoutAmount)],
              ]}
            />
          )}
        </DashboardCard>
        <DashboardCard
          title="최근 감사 로그"
          section={dashboard.auditLogs}
          className="lg:col-span-2"
          footer={<Link href="/admin/audit-logs">감사 로그 전체</Link>}
        >
          {(logs) =>
            logs.length ? (
              <ul className="divide-y divide-line">
                {logs.map((log) => (
                  <li
                    key={log.id}
                    className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-caption"
                  >
                    <span className="min-w-0 wrap-anywhere">
                      <span className="font-semibold">{log.action}</span>
                      {' · '}
                      {log.targetType} {log.targetId}
                    </span>
                    <time dateTime={log.occurredAt} className="text-fg-muted">
                      {formatSeoul(log.occurredAt)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-caption text-fg-muted">
                최근 감사 로그가 없어요
              </p>
            )
          }
        </DashboardCard>
      </div>
    </Page>
  );
}

function DashboardCard<T>({
  title,
  date,
  section,
  className,
  children,
  footer,
}: {
  title: string;
  date?: string;
  section: Section<T>;
  className?: string;
  children: (data: T) => ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Card className={className}>
      <section className="grid gap-3">
        <div>
          <h2 className="text-title font-bold">{title}</h2>
          {date && (
            <time dateTime={date} className="text-caption text-fg-muted">
              {date} (KST)
            </time>
          )}
        </div>
        {section.status === 'ok' ? (
          children(section.data)
        ) : (
          <InlineError>데이터를 불러오지 못했어요</InlineError>
        )}
        {footer && <div className="text-caption">{footer}</div>}
      </section>
    </Card>
  );
}

function Metrics({
  items,
}: {
  items: [label: string, value: number | string, href?: string][];
}) {
  return (
    <dl className="divide-y divide-line">
      {items.map(([label, value, href]) => (
        <div
          key={label}
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
        >
          <dt className="text-caption text-fg-muted">
            {href ? <Link href={href}>{label}</Link> : label}
          </dt>
          <dd className="text-right text-body font-semibold tabular-nums">
            {typeof value === 'number'
              ? `${value.toLocaleString('ko-KR')}건`
              : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
