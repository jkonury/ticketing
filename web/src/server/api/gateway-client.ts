import 'server-only';

import type { z } from 'zod';
import { ApiError, problemSchema } from '@/lib/problem';
import { env } from '@/server/env';
import { sessions } from '@/server/auth/redis';
import { readSessionId } from '@/server/auth/session-cookie';
import type { SessionData, SessionStore } from '@/server/auth/session-store';
import { requestIngressHeaders } from './ingress-address';
import {
  zMemberResponse,
  zRefreshRequest,
  zTokenResponse,
} from './generated/core/zod.gen';

/** 모든 Gateway 호출의 기본 타임아웃. 부가 데이터는 호출처에서 더 짧게 줄 수 있다. */
const DEFAULT_TIMEOUT_MS = 3000;
/** access 만료 이 시간 전부터 미리 갱신한다. */
const REFRESH_MARGIN_MS = 30000;
/** 갱신 락 TTL. 갱신 호출이 멈춰도 락이 영원히 남지 않게 한다. */
const REFRESH_LOCK_TTL_MS = 10000;
/** 락을 잡지 못한 요청이 다른 요청의 갱신 결과를 기다리는 최대 시간. */
const REFRESH_WAIT_MS = 5000;
const REFRESH_WAIT_POLL_MS = 50;

export class SessionExpiredError extends Error {}
export { zMemberResponse as memberSchema };
export type CallOptions<T> = {
  method?: string;
  path: string;
  body?: unknown;
  bodySchema?: z.ZodType;
  schema: z.ZodType<T> | null;
  auth: 'required' | 'optional' | 'none';
  timeoutMs?: number;
  headers?: { idempotencyKey?: string; admissionToken?: string };
  cache?: { revalidateSeconds: number };
};
type Dependencies = {
  fetch: typeof fetch;
  sessions: SessionStore;
  sessionId: () => Promise<string | null>;
  clock: () => number;
  baseUrl: string;
  ingressHeaders?: typeof requestIngressHeaders;
};

type GatewayRequestInit = RequestInit & { next?: { revalidate: number } };

/** 다른 요청이 이미 토큰을 갱신했는지. 갱신은 세션당 한 번만 해야 해서 이 경우 그 결과를 쓴다. */
function tokensRotated(latest: SessionData, old: SessionData) {
  return (
    latest.accessToken !== old.accessToken ||
    latest.refreshToken !== old.refreshToken
  );
}

export function createGatewayClient(deps: Dependencies) {
  const flights = new Map<string, Promise<SessionData>>();
  async function request(
    path: string,
    init: GatewayRequestInit,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    const headers = new Headers(init.headers);
    const ingress = headers.has('Authorization')
      ? null
      : await deps.ingressHeaders?.();
    if (ingress) {
      for (const [name, value] of Object.entries(ingress))
        headers.set(name, value);
      // Next의 공유 Data Cache에 요청별 주소와 증명이 남지 않게 한다.
      init = { ...init, next: undefined, cache: 'no-store', redirect: 'error' };
    }
    try {
      return await deps.fetch(new URL(path, deps.baseUrl), {
        ...init,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      )
        throw new ApiError(504, 'UPSTREAM_TIMEOUT');
      throw error;
    }
  }
  async function readError(response: Response): Promise<never> {
    const body: unknown = await response.json().catch(() => null);
    const parsed = problemSchema.safeParse(body);
    throw new ApiError(
      response.status,
      parsed.success ? parsed.data.code : undefined,
      undefined,
      parsed.success ? parsed.data.seatIds : undefined,
    );
  }
  async function refresh(id: string, old: SessionData): Promise<SessionData> {
    const existing = flights.get(id);
    if (existing) return existing;
    const work = (async () => {
      if (await deps.sessions.tryLock(id, REFRESH_LOCK_TTL_MS)) {
        try {
          const latest = await deps.sessions.get(id);
          if (!latest) throw new SessionExpiredError();
          if (tokensRotated(latest, old)) return latest;
          const response = await request('/api/v1/auth/tokens/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              zRefreshRequest.parse({ refreshToken: latest.refreshToken }),
            ),
            cache: 'no-store',
          });
          if (response.status === 401) throw new SessionExpiredError();
          if (!response.ok) return await readError(response);
          const result = zTokenResponse.safeParse(
            await response.json().catch(() => null),
          );
          if (!result.success) throw new ApiError(502, 'BAD_UPSTREAM_RESPONSE');
          const next = {
            ...latest,
            accessToken: result.data.accessToken,
            refreshToken: result.data.refreshToken,
            accessExpiresAt: deps.clock() + result.data.accessExpiresIn * 1000,
          };
          await deps.sessions.update(id, next);
          return next;
        } catch (error) {
          await deps.sessions.destroy(id);
          if (error instanceof ApiError && error.code === 'MEMBER_SUSPENDED')
            throw new SessionExpiredError();
          throw error;
        } finally {
          await deps.sessions.unlock(id);
        }
      }
      const deadline = Date.now() + REFRESH_WAIT_MS;
      while (Date.now() < deadline) {
        await new Promise((resolve) =>
          setTimeout(resolve, REFRESH_WAIT_POLL_MS),
        );
        const latest = await deps.sessions.get(id);
        if (!latest) throw new SessionExpiredError();
        if (tokensRotated(latest, old)) return latest;
      }
      throw new ApiError(504, 'UPSTREAM_TIMEOUT');
    })();
    flights.set(id, work);
    try {
      return await work;
    } finally {
      flights.delete(id);
    }
  }
  async function call<T>(opts: CallOptions<T>): Promise<T> {
    const method = opts.method ?? 'GET';
    if (opts.cache && (opts.auth !== 'none' || method !== 'GET'))
      throw new Error('공개 GET만 캐시할 수 있습니다');
    const id = opts.auth === 'none' ? null : await deps.sessionId();
    let session = id ? await deps.sessions.get(id) : null;
    if (!session && opts.auth === 'required') throw new SessionExpiredError();
    if (opts.bodySchema && !opts.bodySchema.safeParse(opts.body).success)
      throw new ApiError(400, 'INVALID_REQUEST');
    if (
      session &&
      id &&
      session.accessExpiresAt <= deps.clock() + REFRESH_MARGIN_MS
    )
      session = await refresh(id, session);
    const send = (current: SessionData | null) => {
      const headers = new Headers();
      if (opts.body !== undefined)
        headers.set('Content-Type', 'application/json');
      if (current)
        headers.set('Authorization', `Bearer ${current.accessToken}`);
      if (opts.headers?.idempotencyKey)
        headers.set('Idempotency-Key', opts.headers.idempotencyKey);
      if (opts.headers?.admissionToken)
        headers.set('X-Admission-Token', opts.headers.admissionToken);
      return request(
        opts.path,
        {
          method,
          headers,
          body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
          ...(opts.cache
            ? { next: { revalidate: opts.cache.revalidateSeconds } }
            : { cache: 'no-store' }),
        },
        opts.timeoutMs,
      );
    };
    let response = await send(session);
    if (response.status === 401 && session && id) {
      session = await refresh(id, session);
      response = await send(session);
    }
    if (!response.ok) return await readError(response);
    // schema가 null이면 204 계약이므로 반환 값이 없다.
    if (!opts.schema) return undefined as T;
    const parsed = opts.schema.safeParse(
      await response.json().catch(() => null),
    );
    if (!parsed.success) throw new ApiError(502, 'BAD_UPSTREAM_RESPONSE');
    return parsed.data;
  }
  return { call };
}
export const gateway = createGatewayClient({
  fetch,
  sessions,
  sessionId: readSessionId,
  clock: Date.now,
  baseUrl: env.GATEWAY_URL,
  ingressHeaders: requestIngressHeaders,
});
export async function getMemberForLogin(token: string) {
  const response = await fetch(new URL('/api/v1/members/me', env.GATEWAY_URL), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });
  const result = zMemberResponse.safeParse(
    await response.json().catch(() => null),
  );
  if (!response.ok) throw new ApiError(response.status);
  if (!result.success) throw new ApiError(502, 'BAD_UPSTREAM_RESPONSE');
  return result.data;
}
