import { Suspense } from 'react';
import { RouteLoading } from '@/components/route-loading';
import { Page, PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import { formatSeoul, seoulLocalToInstant } from '@/lib/datetime';
import { listAuditLogs } from '@/server/api/admin';
import { withSessionRedirect } from '@/server/auth/require-user';
import { NextPageLink } from '@/features/admin/next-page-link';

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
      <NextPageLink
        path="/admin/audit-logs"
        filters={{
          action: query.action,
          actorId: query.actorId,
          from: query.from,
          to: query.to,
        }}
        cursor={page.nextCursor}
      />
    </Page>
  );
}
