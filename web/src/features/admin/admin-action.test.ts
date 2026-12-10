import { beforeEach, describe, expect, it, vi } from 'vitest';
import { headers } from 'next/headers';
import { ApiError } from '@/lib/problem';
import { SessionExpiredError } from '@/server/api/gateway-client';
import { ForbiddenError, requireAdmin } from '@/server/auth/require-admin';
import { withSessionRedirect } from '@/server/auth/require-user';
import { runAdminAction } from './admin-action';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('@/server/auth/require-admin', async (original) => ({
  ...(await original<typeof import('@/server/auth/require-admin')>()),
  requireAdmin: vi.fn(),
}));
vi.mock('@/server/auth/require-user', () => ({ withSessionRedirect: vi.fn() }));

const options = {
  forbidden: '관리자만 할 수 있어요.',
  errors: { NOT_FOUND: '대상을 찾을 수 없어요.' },
  fallback: '처리하지 못했어요.',
};
const done = { ok: true, message: '완료했어요.' };

function run(work: () => Promise<{ message: string; ok?: boolean }>) {
  return runAdminAction({ ...options, work });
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
  vi.mocked(withSessionRedirect).mockImplementation((work) => work());
});

describe('runAdminAction', () => {
  it('다른 출처의 요청은 관리자 확인과 작업 전에 거절한다', async () => {
    vi.mocked(headers).mockResolvedValue(
      new Headers({ origin: 'http://elsewhere.test' }) as never,
    );
    const work = vi.fn();

    await expect(run(work)).rejects.toMatchObject({ code: 'CSRF_REJECTED' });

    expect(requireAdmin).not.toHaveBeenCalled();
    expect(work).not.toHaveBeenCalled();
  });

  it('관리자가 아니면 작업 없이 (FORBIDDEN) 문구를 돌려준다', async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new ForbiddenError());
    const work = vi.fn();

    await expect(run(work)).resolves.toEqual({
      message: '관리자만 할 수 있어요. (FORBIDDEN)',
    });

    expect(work).not.toHaveBeenCalled();
  });

  it('권한 확인 중 다른 오류(로그인 이동 등)는 그대로 던진다', async () => {
    const redirect = new Error('NEXT_REDIRECT');
    vi.mocked(requireAdmin).mockRejectedValue(redirect);

    await expect(run(vi.fn())).rejects.toBe(redirect);
  });

  it('작업을 세션 만료 이동 안에서 실행하고 결과를 그대로 돌려준다', async () => {
    const work = vi.fn().mockResolvedValue(done);

    await expect(run(work)).resolves.toBe(done);

    expect(withSessionRedirect).toHaveBeenCalledTimes(1);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('매핑된 ApiError 코드는 문구 뒤에 (코드)를 붙인다', async () => {
    const result = await run(async () => {
      throw new ApiError(404, 'NOT_FOUND');
    });

    expect(result).toEqual({ message: '대상을 찾을 수 없어요. (NOT_FOUND)' });
  });

  it('매핑이 없는 403 응답은 권한 문구로 바꾼다', async () => {
    const result = await run(async () => {
      throw new ApiError(403, 'SOMETHING');
    });

    expect(result).toEqual({ message: '관리자만 할 수 있어요. (FORBIDDEN)' });
  });

  it.each([
    [new ApiError(500, 'X')],
    [new ApiError(409)],
    [new ApiError(400, 'constructor')],
    [new Error('boom')],
  ])('그 밖의 오류는 일반 문구와 (UNKNOWN)으로 바꾼다', async (error) => {
    const result = await run(async () => {
      throw error;
    });

    expect(result).toEqual({ message: '처리하지 못했어요. (UNKNOWN)' });
  });

  it('세션 만료는 문구로 바꾸지 않고 다시 던져 로그인으로 보낸다', async () => {
    const expired = new SessionExpiredError();

    await expect(
      run(async () => {
        throw expired;
      }),
    ).rejects.toBe(expired);
  });
});
