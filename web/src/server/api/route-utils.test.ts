import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/problem';
import { SessionExpiredError } from './gateway-client';
import { mutationRoute, queryRoute } from './route-utils';

const context = { params: Promise.resolve({ id: '7' }) };
function request(origin?: string, method = 'POST') {
  return new Request('http://localhost:13000/api/x', {
    method,
    headers: origin ? { origin } : {},
  });
}

describe('queryRoute', () => {
  it('요청과 컨텍스트를 핸들러에 그대로 넘기고 응답을 돌려준다', async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const incoming = request(undefined, 'GET');

    const response = await queryRoute(handler)(incoming, context);

    expect(handler).toHaveBeenCalledWith(incoming, context);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('조회는 Origin을 검사하지 않는다', async () => {
    const response = await queryRoute(async () => Response.json({}))(
      request('https://evil.test', 'GET'),
      context,
    );

    expect(response.status).toBe(200);
  });

  it.each([
    [new SessionExpiredError(), 401, 'SESSION_EXPIRED'],
    [new ApiError(404, 'BOOKING_NOT_FOUND'), 404, 'BOOKING_NOT_FOUND'],
    [new SyntaxError('bad json'), 400, 'INVALID_REQUEST'],
    [new Error('boom'), 500, 'INTERNAL_ERROR'],
  ])('던진 오류를 오류 응답으로 바꾼다', async (error, status, code) => {
    const response = await queryRoute(async () => {
      throw error;
    })(request(undefined, 'GET'), context);

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code, status });
  });
});

describe('mutationRoute', () => {
  it('같은 Origin이면 핸들러를 실행한다', async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));

    const response = await mutationRoute(handler)(
      request('http://localhost:13000'),
      context,
    );

    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it.each([['https://evil.test'], [undefined]])(
    'Origin이 %s이면 핸들러를 실행하지 않고 403으로 응답한다',
    async (origin) => {
      const handler = vi.fn(async () => Response.json({}));

      const response = await mutationRoute(handler)(request(origin), context);

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        status: 403,
        code: 'CSRF_REJECTED',
      });
      expect(handler).not.toHaveBeenCalled();
    },
  );

  it('핸들러가 던진 오류도 오류 응답으로 바꾼다', async () => {
    const response = await mutationRoute(async () => {
      throw new SessionExpiredError();
    })(request('http://localhost:13000'), context);

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'SESSION_EXPIRED' });
  });
});
