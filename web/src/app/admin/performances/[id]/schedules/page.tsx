import { notFound } from 'next/navigation';
import { Page, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { InlineError } from '@/components/ui/feedback';
import { parsePositiveId } from '@/features/admin/admin-filters';
import { QueueWindowForm } from '@/features/admin/queue-window-form';
import { formatSeoul } from '@/lib/datetime';
import { ApiError } from '@/lib/problem';
import { getAdminPerformanceSchedules } from '@/server/aggregate/admin-performance-schedules';
import { withSessionRedirect } from '@/server/auth/require-user';

export default async function PerformanceSchedulesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = parsePositiveId((await params).id);
  if (id === undefined) notFound();
  const performance = await withSessionRedirect(() =>
    getAdminPerformanceSchedules(id),
  ).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return (
    <Page>
      <PageHeader title="회차·대기열 관리" description={performance.title} />
      {performance.schedules.length === 0 ? (
        <p className="text-body text-fg-muted">등록된 회차가 없어요.</p>
      ) : (
        <ul className="grid gap-4">
          {performance.schedules.map((schedule) => (
            <li key={schedule.id}>
              <Card className="grid gap-4">
                <h2 className="text-heading font-bold">
                  {formatSeoul(schedule.startsAt)}
                </h2>
                {schedule.window.status === 'unavailable' ? (
                  <InlineError>
                    대기열 적용 기간을 조회하지 못했어요. 잠시 뒤 새로고침해
                    주세요.
                  </InlineError>
                ) : (
                  <>
                    <div className="grid gap-1 text-caption text-fg-muted">
                      <p>대기열 적용 기간 (서울 시각)</p>
                      <p>
                        {schedule.window.data
                          ? `${formatSeoul(schedule.window.data.startsAt)} ~ ${formatSeoul(schedule.window.data.endsAt)}`
                          : '설정된 기간이 없어요.'}
                      </p>
                    </div>
                    <QueueWindowForm
                      performanceId={id}
                      scheduleId={schedule.id}
                      window={schedule.window.data}
                    />
                  </>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
