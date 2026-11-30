import { Suspense } from 'react';
import Link from 'next/link';
import { RouteLoading } from '@/components/route-loading';
import { Page, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClassName } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import { formatSeoul } from '@/lib/datetime';
import { listAdminMembers } from '@/server/api/admin';
import { withSessionRedirect } from '@/server/auth/require-user';
import {
  parsePositiveId,
  readSearchParam,
} from '@/features/admin/admin-filters';
import { MemberActions } from '@/features/admin/member-actions';

const roleLabels: Record<string, string> = {
  USER: '일반 회원',
  ORGANIZER: '주최자',
  ADMIN: '운영자',
};

const statusLabels = {
  ACTIVE: '이용 가능',
  SUSPENDED: '이용 정지',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function Route({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Members searchParams={searchParams} />
    </Suspense>
  );
}

async function Members({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const email = readSearchParam(params.email);
  const cursor = parsePositiveId(params.cursor);
  const status =
    params.status === 'ACTIVE' || params.status === 'SUSPENDED'
      ? params.status
      : undefined;
  const page = await withSessionRedirect(() =>
    listAdminMembers({ email, status, cursor }),
  );
  const next = new URLSearchParams();
  if (email) next.set('email', email);
  if (status) next.set('status', status);
  if (page.nextCursor != null) next.set('cursor', String(page.nextCursor));
  return (
    <Page>
      <PageHeader title="회원 관리" />
      <form className="flex flex-wrap items-end gap-3">
        <Field label="이메일" className="w-full max-w-100">
          {(c) => <Input {...c} name="email" defaultValue={email ?? ''} />}
        </Field>
        <Field label="상태" className="w-34">
          {(control) => (
            <Select {...control} name="status" defaultValue={status ?? ''}>
              <option value="">전체</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit">검색</Button>
      </form>
      <RecordTable
        label="회원 목록"
        items={page.items}
        getKey={(member) => member.id}
        rowHeading={{
          label: '회원',
          cell: (member) => (
            <>
              <p className="leading-snug">{member.name}</p>
              <p className="mt-1 text-caption font-normal break-normal wrap-anywhere text-fg-muted">
                {member.email}
              </p>
            </>
          ),
        }}
        columns={[
          {
            label: '회원 정보',
            cell: (member) => (
              <p className="text-caption text-fg-muted">
                #{member.id} · {formatSeoul(member.createdAt)}
              </p>
            ),
          },
          {
            label: '권한과 상태',
            cell: (member) => (
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{roleLabels[member.role]}</Badge>
                <Badge
                  tone={member.status === 'SUSPENDED' ? 'danger' : 'success'}
                >
                  {statusLabels[member.status]}
                </Badge>
              </div>
            ),
          },
          {
            label: '관리',
            cell: (member) => (
              <MemberActions
                id={member.id}
                name={member.name}
                email={member.email}
                role={member.role}
                suspended={member.status === 'SUSPENDED'}
              />
            ),
          },
        ]}
      />
      {page.nextCursor != null && (
        <Link
          href={`/admin/members?${next}`}
          className={buttonClassName({ variant: 'secondary' })}
        >
          다음 페이지
        </Link>
      )}
    </Page>
  );
}
