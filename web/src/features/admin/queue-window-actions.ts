'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { ApiError } from '@/lib/problem';
import { deleteQueueWindow, putQueueWindow } from '@/server/api/admin';
import { SessionExpiredError } from '@/server/api/gateway-client';
import { assertSameOrigin } from '@/server/auth/csrf';
import { ForbiddenError, requireAdmin } from '@/server/auth/require-admin';
import { withSessionRedirect } from '@/server/auth/require-user';
import { parsePositiveId, readDateFilter } from './admin-filters';

export type QueueWindowState = { message: string; ok?: boolean };

const positiveId = z
  .string()
  .transform(parsePositiveId)
  .pipe(z.int().positive());
const target = { performanceId: positiveId, scheduleId: positiveId };
const seoulTime = z.string().transform(readDateFilter).pipe(z.iso.datetime());
const input = z.discriminatedUnion('intent', [
  z.object({
    ...target,
    intent: z.literal('save'),
    startsAt: seoulTime,
    endsAt: seoulTime,
  }),
  z.object({ ...target, intent: z.literal('clear') }),
]);

const forbidden = '관리자만 대기열 적용 기간을 변경할 수 있어요. (FORBIDDEN)';
const invalidDates =
  '시작과 종료 시각을 확인해 주세요. 시작은 종료보다 빨라야 해요.';

function queueWindowError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return forbidden;
    if (error.code === 'SCHEDULE_NOT_FOUND')
      return '회차를 찾을 수 없어요. (SCHEDULE_NOT_FOUND)';
    if (error.code === 'INVALID_REQUEST_BODY')
      return `${invalidDates} (INVALID_REQUEST_BODY)`;
  }
  return '대기열 적용 기간을 변경하지 못했어요. 잠시 뒤 다시 시도해 주세요. (UNKNOWN)';
}

export async function changeQueueWindowAction(
  _state: QueueWindowState,
  form: FormData,
): Promise<QueueWindowState> {
  assertSameOrigin(new Headers(await headers()));
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof ForbiddenError) return { message: forbidden };
    throw error;
  }

  const parsed = input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: `${invalidDates} (INVALID_REQUEST)` };
  const data = parsed.data;
  if (data.intent === 'save' && data.startsAt >= data.endsAt)
    return { message: `${invalidDates} (INVALID_REQUEST)` };

  const failure = await withSessionRedirect(async () => {
    try {
      if (data.intent === 'save')
        await putQueueWindow(data.scheduleId, {
          startsAt: data.startsAt,
          endsAt: data.endsAt,
        });
      else await deleteQueueWindow(data.scheduleId);
    } catch (error) {
      if (error instanceof SessionExpiredError) throw error;
      return queueWindowError(error);
    }
  });
  if (failure) return { message: failure };

  revalidatePath(`/admin/performances/${data.performanceId}/schedules`);
  return {
    ok: true,
    message:
      data.intent === 'save'
        ? '대기열 적용 기간을 저장했어요.'
        : '대기열 적용 기간을 해제했어요.',
  };
}
