import 'server-only';
import { z, ZodError } from 'zod';
import { ApiError } from '@/lib/problem';
import { assertSameOrigin } from '@/server/auth/csrf';
import { SessionExpiredError } from './gateway-client';
export const positiveId = z.coerce.number().int().positive();
export function errorResponse(error: unknown) {
  if (error instanceof SessionExpiredError)
    return Response.json(
      { code: 'SESSION_EXPIRED', status: 401 },
      { status: 401 },
    );
  if (error instanceof ZodError || error instanceof SyntaxError)
    return Response.json(
      { code: 'INVALID_REQUEST', status: 400 },
      { status: 400 },
    );
  if (error instanceof ApiError) {
    const body = {
      code: error.code ?? 'UPSTREAM_ERROR',
      status: error.status,
      ...(error.code === 'SEAT_ALREADY_HELD' && error.seatIds
        ? { seatIds: error.seatIds }
        : {}),
    };
    return Response.json(body, { status: error.status });
  }
  return Response.json(
    { code: 'INTERNAL_ERROR', status: 500 },
    { status: 500 },
  );
}

/** 동적 세그먼트가 있는 Route Handler의 두 번째 인자. 예: `ParamsContext<'id'>` */
export type ParamsContext<Name extends string> = {
  params: Promise<Record<Name, string>>;
};
type RouteHandler<Context> = (
  request: Request,
  context: Context,
) => Response | Promise<Response>;
// 세그먼트 매개변수를 쓰지 않는 핸들러는 두 번째 인자를 생략해 호출할 수 있다.
type ContextArgs<Context> = unknown extends Context
  ? [context?: unknown]
  : [context: Context];

/** 조회 Route Handler. 던진 오류를 BFF 오류 응답으로 바꾼다. */
export function queryRoute<Context = unknown>(handler: RouteHandler<Context>) {
  return async (
    request: Request,
    ...[context]: ContextArgs<Context>
  ): Promise<Response> => {
    try {
      return await handler(request, context as Context);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** 변경(POST·PUT·PATCH·DELETE) Route Handler. 핸들러 전에 Origin을 검사한다. */
export function mutationRoute<Context = unknown>(
  handler: RouteHandler<Context>,
) {
  return queryRoute<Context>((request, context) => {
    assertSameOrigin(request.headers);
    return handler(request, context);
  });
}
