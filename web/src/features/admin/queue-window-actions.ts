'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { deleteQueueWindow, putQueueWindow } from '@/server/api/admin';
import { runAdminAction } from './admin-action';
import { positiveIdField, readDateFilter } from './admin-filters';

export type QueueWindowState = { message: string; ok?: boolean };

const target = { performanceId: positiveIdField, scheduleId: positiveIdField };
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

const invalidDates =
  '시작과 종료 시각을 확인해 주세요. 시작은 종료보다 빨라야 해요.';
const errors = {
  SCHEDULE_NOT_FOUND: '회차를 찾을 수 없어요.',
  INVALID_REQUEST_BODY: invalidDates,
};

export async function changeQueueWindowAction(
  _state: QueueWindowState,
  form: FormData,
): Promise<QueueWindowState> {
  return runAdminAction({
    forbidden: '관리자만 대기열 적용 기간을 변경할 수 있어요.',
    errors,
    fallback:
      '대기열 적용 기간을 변경하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    work: async () => {
      const parsed = input.safeParse(Object.fromEntries(form));
      if (!parsed.success)
        return { message: `${invalidDates} (INVALID_REQUEST)` };
      const data = parsed.data;
      if (data.intent === 'save' && data.startsAt >= data.endsAt)
        return { message: `${invalidDates} (INVALID_REQUEST)` };

      if (data.intent === 'save')
        await putQueueWindow(data.scheduleId, {
          startsAt: data.startsAt,
          endsAt: data.endsAt,
        });
      else await deleteQueueWindow(data.scheduleId);

      revalidatePath(`/admin/performances/${data.performanceId}/schedules`);
      return {
        ok: true,
        message:
          data.intent === 'save'
            ? '대기열 적용 기간을 저장했어요.'
            : '대기열 적용 기간을 해제했어요.',
      };
    },
  });
}
