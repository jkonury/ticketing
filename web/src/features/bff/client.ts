import { z } from 'zod';

const errorBodySchema = z.object({
  code: z.string(),
  seatIds: z.array(z.number()).optional(),
});

/** BFF가 돌려준 오류. 응답을 해석하지 못하거나 연결이 끊기면 코드는 `UNKNOWN`이다. */
export class BffError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly seatIds?: number[],
  ) {
    super(code);
    this.name = 'BffError';
  }
}

export function bffErrorCode(error: unknown) {
  return error instanceof BffError ? error.code : 'UNKNOWN';
}

/** 브라우저에서 BFF 라우트(`/api/**`)를 호출한다. 성공하면 JSON 본문을, 204면 `null`을 돌려준다. */
export async function bffFetch(path: string, method: string, body?: unknown) {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    throw new BffError('UNKNOWN', 0);
  }
  if (response.status === 204) return null;
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new BffError('UNKNOWN', response.status);
  }
  if (response.ok) return data;
  const error = errorBodySchema.safeParse(data);
  throw error.success
    ? new BffError(error.data.code, response.status, error.data.seatIds)
    : new BffError('UNKNOWN', response.status);
}
