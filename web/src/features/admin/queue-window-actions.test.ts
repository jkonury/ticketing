import { beforeEach, describe, expect, it, vi } from 'vitest';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ApiError } from '@/lib/problem';
import { deleteQueueWindow, putQueueWindow } from '@/server/api/admin';
import { ForbiddenError, requireAdmin } from '@/server/auth/require-admin';
import { changeQueueWindowAction } from './queue-window-actions';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/api/admin', () => ({
  deleteQueueWindow: vi.fn(),
  putQueueWindow: vi.fn(),
}));
vi.mock('@/server/auth/require-admin', async (original) => ({
  ...(await original<typeof import('@/server/auth/require-admin')>()),
  requireAdmin: vi.fn(),
}));
vi.mock('@/server/auth/require-user', () => ({
  withSessionRedirect: <T>(work: () => Promise<T>) => work(),
}));

const initial = { message: '' };
const startsAt = '2026-12-01T00:30';
const endsAt = '2026-12-01T01:00';

function change(values: Record<string, string> = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    performanceId: '3',
    scheduleId: '9',
    intent: 'save',
    startsAt,
    endsAt,
    ...values,
  })) {
    form.set(key, value);
  }
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(headers).mockResolvedValue(
    new Headers({ origin: 'http://localhost:13000' }) as never,
  );
  vi.mocked(requireAdmin).mockResolvedValue({
    memberId: 1,
    name: '관리자',
    role: 'ADMIN',
  });
});

describe('대기열 적용 기간 관리 액션', () => {
  it.each(['2026-11-30T23:00', startsAt, '2026-12-01T25:00'])(
    '종료 시각 %s는 저장하지 않는다',
    async (endsAt) => {
      const result = await changeQueueWindowAction(initial, change({ endsAt }));
      expect(result.message).toContain('시작과 종료');
      expect(result.message).toMatch(/\(INVALID_REQUEST\)$/);
      expect(putQueueWindow).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it('서울 시각을 변환해 저장하고 해당 공연의 회차 화면을 갱신한다', async () => {
    await expect(
      changeQueueWindowAction(initial, change()),
    ).resolves.toMatchObject({ ok: true });
    expect(putQueueWindow).toHaveBeenCalledExactlyOnceWith(9, {
      startsAt: '2026-11-30T15:30:00.000Z',
      endsAt: '2026-11-30T16:00:00.000Z',
    });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      '/admin/performances/3/schedules',
    );
  });

  it('기간을 해제할 때는 시각 입력 없이 해당 화면을 갱신한다', async () => {
    await expect(
      changeQueueWindowAction(
        initial,
        change({ intent: 'clear', startsAt: '', endsAt: '' }),
      ),
    ).resolves.toMatchObject({ ok: true });
    expect(deleteQueueWindow).toHaveBeenCalledExactlyOnceWith(9);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      '/admin/performances/3/schedules',
    );
  });

  it('회차를 찾지 못하면 오류 코드에 맞는 안내를 반환한다', async () => {
    vi.mocked(putQueueWindow).mockRejectedValue(
      new ApiError(404, 'SCHEDULE_NOT_FOUND', '내부 메시지'),
    );
    const result = await changeQueueWindowAction(initial, change());
    expect(result).toEqual({
      message: '회차를 찾을 수 없어요. (SCHEDULE_NOT_FOUND)',
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError(400, 'INVALID_REQUEST_BODY'), '(INVALID_REQUEST_BODY)'],
    [new ApiError(403, 'FORBIDDEN'), '(FORBIDDEN)'],
    [new ApiError(500, 'X'), '(UNKNOWN)'],
    [new Error('boom'), '(UNKNOWN)'],
  ])(
    '그 밖의 실패도 오류 코드로 끝나는 문구로 안내한다',
    async (error, suffix) => {
      vi.mocked(putQueueWindow).mockRejectedValue(error);
      const result = await changeQueueWindowAction(initial, change());
      expect(result.message.endsWith(suffix)).toBe(true);
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it('다른 출처의 요청은 관리자 권한을 확인하기 전에 거부한다', async () => {
    vi.mocked(headers).mockResolvedValue(
      new Headers({ origin: 'https://elsewhere.test' }) as never,
    );
    await expect(changeQueueWindowAction(initial, change())).rejects.toThrow();
    expect(requireAdmin).not.toHaveBeenCalled();
    expect(putQueueWindow).not.toHaveBeenCalled();
  });

  it('화면을 연 뒤 권한을 잃은 회원은 변경할 수 없다', async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new ForbiddenError());
    const result = await changeQueueWindowAction(initial, change());
    expect(result.message).toMatch(/\(FORBIDDEN\)$/);
    expect(putQueueWindow).not.toHaveBeenCalled();
  });
});
