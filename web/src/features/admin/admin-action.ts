import 'server-only';
import { headers } from 'next/headers';
import { ApiError } from '@/lib/problem';
import { SessionExpiredError } from '@/server/api/gateway-client';
import { assertSameOrigin } from '@/server/auth/csrf';
import { ForbiddenError, requireAdmin } from '@/server/auth/require-admin';
import { withSessionRedirect } from '@/server/auth/require-user';

type Message = { message: string };

function withCode(message: string, code: string) {
  return `${message} (${code})`;
}

/**
 * 관리자 Server Action의 공통 흐름이다. 출처를 검증하고 관리자 권한을 다시 확인한 뒤 `work`를
 * 세션 만료 이동 안에서 실행한다. 안내 문구는 모두 `(코드)`로 끝난다.
 * - `forbidden`: 관리자가 아니거나 백엔드가 403을 돌려줄 때(FORBIDDEN)
 * - `errors`: ApiError 코드별 문구
 * - `fallback`: 그 밖의 실패(UNKNOWN)
 * 입력 검증 문구와 `revalidatePath`는 `work` 안에서 액션이 정한다. `redirect()`는 오류로
 * 바뀌지 않도록 `work` 밖에서 호출한다.
 */
export async function runAdminAction<State extends Message>({
  forbidden,
  errors,
  fallback,
  work,
}: {
  forbidden: string;
  errors: Record<string, string>;
  fallback: string;
  work: () => Promise<State>;
}): Promise<State | Message> {
  assertSameOrigin(new Headers(await headers()));
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof ForbiddenError)
      return { message: withCode(forbidden, 'FORBIDDEN') };
    throw error;
  }

  return withSessionRedirect(async () => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof SessionExpiredError) throw error;
      if (error instanceof ApiError) {
        if (error.code && Object.hasOwn(errors, error.code))
          return { message: withCode(errors[error.code], error.code) };
        if (error.status === 403)
          return { message: withCode(forbidden, 'FORBIDDEN') };
      }
      return { message: withCode(fallback, 'UNKNOWN') };
    }
  });
}
