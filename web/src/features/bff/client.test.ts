import { afterEach, describe, expect, it, vi } from 'vitest';
import { BffError, bffErrorCode, bffFetch } from './client';

function stubFetch(response: {
  ok: boolean;
  status: number;
  json?: () => Promise<unknown>;
}) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('요청이 실패해야 해요.');
}

describe('bffFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('204 응답은 본문 없이 null을 돌려준다', async () => {
    const fetchMock = stubFetch({ ok: true, status: 204 });

    await expect(bffFetch('/api/x', 'DELETE')).resolves.toBeNull();

    expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'DELETE' });
  });

  it('본문이 있으면 JSON으로 보내고 응답 본문을 돌려준다', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => ({ bookingId: 7 }),
    });

    await expect(bffFetch('/api/x', 'POST', { seatIds: [1] })).resolves.toEqual(
      { bookingId: 7 },
    );

    expect(fetchMock).toHaveBeenCalledWith('/api/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seatIds: [1] }),
    });
  });

  it('오류 응답은 코드와 상태, 충돌 좌석을 담은 BffError로 던진다', async () => {
    stubFetch({
      ok: false,
      status: 409,
      json: async () => ({ code: 'SEAT_ALREADY_HELD', seatIds: [2, 3] }),
    });

    const error = await failureOf(bffFetch('/api/x', 'POST', {}));

    expect(error).toBeInstanceOf(BffError);
    expect(error).toMatchObject({
      code: 'SEAT_ALREADY_HELD',
      status: 409,
      seatIds: [2, 3],
    });
  });

  it('좌석 목록이 없는 오류는 seatIds가 비어 있다', async () => {
    stubFetch({
      ok: false,
      status: 401,
      json: async () => ({ code: 'SESSION_EXPIRED' }),
    });

    const error = await failureOf(bffFetch('/api/x', 'GET'));

    expect(error).toMatchObject({ code: 'SESSION_EXPIRED', status: 401 });
    expect((error as BffError).seatIds).toBeUndefined();
  });

  it('JSON이 아닌 오류 본문은 UNKNOWN으로 던진다', async () => {
    stubFetch({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });

    expect(await failureOf(bffFetch('/api/x', 'GET'))).toMatchObject({
      code: 'UNKNOWN',
      status: 502,
    });
  });

  it('코드가 없는 오류 본문도 UNKNOWN으로 던진다', async () => {
    stubFetch({ ok: false, status: 500, json: async () => ({ message: 'x' }) });

    expect(await failureOf(bffFetch('/api/x', 'GET'))).toMatchObject({
      code: 'UNKNOWN',
      status: 500,
    });
  });

  it('네트워크 실패는 상태 0의 UNKNOWN으로 던진다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    expect(await failureOf(bffFetch('/api/x', 'GET'))).toMatchObject({
      code: 'UNKNOWN',
      status: 0,
    });
  });

  it('성공 응답 본문이 JSON이 아니면 UNKNOWN으로 던진다', async () => {
    stubFetch({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected end of JSON input');
      },
    });

    expect(await failureOf(bffFetch('/api/x', 'GET'))).toMatchObject({
      code: 'UNKNOWN',
      status: 200,
    });
  });
});

describe('bffErrorCode', () => {
  it('BffError는 코드를, 그 밖의 값은 UNKNOWN을 돌려준다', () => {
    expect(bffErrorCode(new BffError('COUPON_EXPIRED', 400))).toBe(
      'COUPON_EXPIRED',
    );
    expect(bffErrorCode(new Error('x'))).toBe('UNKNOWN');
    expect(bffErrorCode({ code: 'LOOKS_LIKE' })).toBe('UNKNOWN');
  });
});
