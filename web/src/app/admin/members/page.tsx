import { Suspense } from 'react';
import Link from 'next/link';
import { RouteLoading } from '@/components/route-loading';
import { Page, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClassName } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RecordTable } from '@/components/ui/record-table';
import { formatSeoul } from '@/lib/datetime';
import { listAdminMembers } from '@/server/api/admin';
import { withSessionRedirect } from '@/server/auth/require-user';
import { RoleForm } from '@/features/admin/role-form';
import { SuspensionForm } from '@/features/admin/suspension-form';

type SearchParams = Promise<{ email?: string; cursor?: string }>;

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
  const { email, cursor } = await searchParams;
  const cursorNumber = cursor ? Number(cursor) : undefined;
  const page = await withSessionRedirect(() =>
    listAdminMembers({
      email: email || undefined,
      cursor: Number.isFinite(cursorNumber) ? cursorNumber : undefined,
    }),
  );
  const next = new URLSearchParams();
  if (email) next.set('email', email);
  if (page.nextCursor != null) next.set('cursor', String(page.nextCursor));
  return (
    <Page>
      <PageHeader title="회원 관리" />
      <form className="flex flex-wrap items-end gap-3">
        <Field label="이메일" className="w-full max-w-100">
          {(c) => <Input {...c} name="email" defaultValue={email ?? ''} />}
        </Field>
        <Button type="submit">검색</Button>
      </form>
      <RecordTable
        label="회원 목록"
        items={page.items}
        getKey={(member) => member.id}
        rowHeading={{ label: '이메일', cell: (member) => member.email }}
        columns={[
          { label: 'ID', cell: (member) => member.id },
          { label: '이름', cell: (member) => member.name },
          { label: '가입일', cell: (member) => formatSeoul(member.createdAt) },
          {
            label: '역할',
            cell: (member) => (
              <RoleForm memberId={member.id} role={member.role} />
            ),
          },
          {
            label: '이용 상태',
            cell: (member) => (
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={member.status === 'SUSPENDED' ? 'danger' : 'success'}
                >
                  {member.status === 'SUSPENDED' ? '이용 정지' : '이용 가능'}
                </Badge>
                {(member.role !== 'ADMIN' || member.status === 'SUSPENDED') && (
                  <SuspensionForm
                    key={member.status}
                    id={member.id}
                    target="member"
                    name={member.email}
                    suspended={member.status === 'SUSPENDED'}
                  />
                )}
              </div>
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
