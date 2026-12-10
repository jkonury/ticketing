import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { BffError, bffFetch } from './client';

/**
 * 화면에서 BFF를 부르는 함수를 돌려준다. 세션이 만료됐으면 `/login`으로 이동한 뒤
 * 오류를 그대로 던지므로 호출처는 화면별 안내만 정하면 된다.
 */
export function useBffCall() {
  const router = useRouter();
  return useCallback(
    async (path: string, method: string, body?: unknown) => {
      try {
        return await bffFetch(path, method, body);
      } catch (error) {
        if (error instanceof BffError && error.code === 'SESSION_EXPIRED')
          router.push('/login');
        throw error;
      }
    },
    [router],
  );
}
