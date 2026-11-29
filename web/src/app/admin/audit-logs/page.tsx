import { Suspense } from 'react';
import Link from 'next/link';
import { RouteLoading } from '@/components/route-loading';
import { Page, PageHeader } from '@/components/layout/page';
import { Button, buttonClassName } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import { formatSeoul, seoulLocalToInstant } from '@/lib/datetime';
import { listAuditLogs } from '@/server/api/admin';
import { withSessionRedirect } from '@/server/auth/require-user';

type Query = {
  action?: string;
  actorId?: string;
  from?: string;
  to?: string;
  cursor?: string;
};

function toNumber(value?: string) {
  const number = value ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
}
function toInstant(value?: string) {
  if (!value) return undefined;
  try {
    return seoulLocalToInstant(value);
  } catch {
    return undefined;
  }
}

export default function Route({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <AuditLogs searchParams={searchParams} />
    </Suspense>
  );
}

async function AuditLogs({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const page = await withSessionRedirect(() =>
    listAuditLogs({
      action: query.action || undefined,
      actorId: toNumber(query.actorId),
      from: toInstant(query.from),
      to: toInstant(query.to),
      cursor: toNumber(query.cursor),
    }),
  );
  const next = new URLSearchParams();
  for (const key of ['action', 'actorId', 'from', 'to'] as const)
    if (query[key]) next.set(key, query[key]);
  if (page.nextCursor !== null) next.set('cursor', String(page.nextCursor));
  return (
    <Page>
      <PageHeader title="감사 로그" />
      <form className="grid gap-4 md:grid-cols-2">
        <Field label="액션">
          {(c) => (
            <Input {...c} name="action" defaultValue={query.action ?? ''} />
          )}
        </Field>
        <Field label="행위자 ID">
          {(c) => (
            <Input {...c} name="actorId" defaultValue={query.actorId ?? ''} />
          )}
        </Field>
        <Field label="시작">
          {(c) => (
            <Input
              {...c}
              type="datetime-local"
              name="from"
              defaultValue={query.from ?? ''}
            />
          )}
        </Field>
        <Field label="종료">
          {(c) => (
            <Input
              {...c}
              type="datetime-local"
              name="to"
              defaultValue={query.to ?? ''}
            />
          )}
        </Field>
        <div>
          <Button type="submit">조회</Button>
        </div>
      </form>
      <RecordTable
        label="감사 로그 목록"
        items={page.items}
        getKey={(log) => log.id}
        rowHeading={{ label: '액션', cell: (log) => log.action }}
        columns={[
          { label: '일시', cell: (log) => formatSeoul(log.occurredAt) },
          { label: '행위자', cell: (log) => log.actorId ?? '-' },
          { label: '대상', cell: (log) => `${log.targetType} ${log.targetId}` },
          {
            label: '상세',
            cell: (log) => <code>{JSON.stringify(log.detail ?? {})}</code>,
          },
        ]}
      />
      {page.nextCursor !== null && (
        <Link
          href={`/admin/audit-logs?${next}`}
          className={buttonClassName({ variant: 'secondary' })}
        >
          다음 페이지
        </Link>
      )}
    </Page>
  );
}
