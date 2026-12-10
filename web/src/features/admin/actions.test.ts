import { beforeEach, describe, expect, it, vi } from 'vitest';
import { headers } from 'next/headers';
import { ApiError } from '@/lib/problem';
import { changeMemberRole } from '@/server/api/admin';
import { ForbiddenError, requireAdmin } from '@/server/auth/require-admin';
import { changeRoleAction } from './actions';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/api/admin', async (original) => ({
  ...(await original<typeof import('@/server/api/admin')>()),
  changeMemberRole: vi.fn(),
}));
vi.mock('@/server/auth/require-admin', async (original) => ({
  ...(await original<typeof import('@/server/auth/require-admin')>()),
  requireAdmin: vi.fn(),
}));
vi.mock('@/server/auth/require-user', () => ({
  withSessionRedirect: <T>(work: () => Promise<T>) => work(),
}));

const codeSuffix = /\([A-Z_]+\)$/;
const admin = { memberId: 1, name: 'a', role: 'ADMIN' } as const;

function form() {
  const data = new FormData();
  data.set('memberId', '3');
  data.set('role', 'ORGANIZER');
  return data;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(headers).mockResolvedValue(
    new Headers({ origin: 'http://localhost:13000' }) as never,
  );
});

describe('역할 변경 액션', () => {
  it('Origin이 다르면 거부한다', async () => {
    vi.mocked(headers).mockResolvedValue(
      new Headers({ origin: 'http://evil.test' }) as never,
    );
    await expect(changeRoleAction({ message: '' }, form())).rejects.toThrow();
    expect(changeMemberRole).not.toHaveBeenCalled();
  });
  it('관리자가 아니면 거부한다', async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new ForbiddenError());
    const result = await changeRoleAction({ message: '' }, form());
    expect(result.message).toContain('FORBIDDEN');
    expect(result.message).toMatch(codeSuffix);
    expect(changeMemberRole).not.toHaveBeenCalled();
  });
  it('잘못된 입력은 오류 코드와 함께 거부한다', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(admin);
    const data = form();
    data.set('memberId', '0');
    const result = await changeRoleAction({ message: '' }, data);
    expect(result.message).toMatch(/\(INVALID_REQUEST\)$/);
    expect(changeMemberRole).not.toHaveBeenCalled();
  });
  it.each([
    [new ApiError(409, 'LAST_ADMIN'), '(LAST_ADMIN)'],
    [new ApiError(404, 'MEMBER_NOT_FOUND'), '(MEMBER_NOT_FOUND)'],
    [new ApiError(403, 'FORBIDDEN'), '(FORBIDDEN)'],
    [new ApiError(500, 'X'), '(UNKNOWN)'],
    [new Error('boom'), '(UNKNOWN)'],
  ])('API 오류는 코드로 끝나는 문구로 바꾼다', async (error, suffix) => {
    vi.mocked(requireAdmin).mockResolvedValue(admin);
    vi.mocked(changeMemberRole).mockRejectedValue(error);
    const result = await changeRoleAction({ message: '' }, form());
    expect(result.message.endsWith(suffix)).toBe(true);
    expect(result.message).toMatch(codeSuffix);
  });
  it('관리자는 역할을 변경한다', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({
      memberId: 1,
      name: 'a',
      role: 'ADMIN',
    });
    vi.mocked(changeMemberRole).mockResolvedValue({
      id: 3,
      email: 'x@y.z',
      name: 'x',
      role: 'ORGANIZER',
    });
    const result = await changeRoleAction({ message: '' }, form());
    expect(changeMemberRole).toHaveBeenCalledWith(3, 'ORGANIZER');
    expect(result.message).toContain('ORGANIZER');
  });
});
