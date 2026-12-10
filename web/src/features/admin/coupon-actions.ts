'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  createCoupon,
  grantCoupons,
  revokeIssuedCoupon,
  stopCoupon,
  updateCoupon,
} from '@/server/api/admin-coupons';
import { runAdminAction } from './admin-action';
import { positiveIdField } from './admin-filters';
import { buildCouponBody, parseMemberIds } from './coupon-input';

export type CouponActionState = { message: string };

const INVALID_INPUT = '입력 내용을 확인해 주세요.';
const INVALID = `${INVALID_INPUT} (INVALID_REQUEST)`;
const CODE_MESSAGES = {
  COUPON_DEFINITION_LOCKED:
    '발급이 시작된 쿠폰은 이름·설명·종료일만 바꿀 수 있어요.',
  COUPON_VALID_UNTIL_SHORTENED: '종료일은 앞당길 수 없어요.',
  COUPON_NOT_ISSUABLE: '중지된 쿠폰은 발급할 수 없어요.',
  COUPON_NOT_REVOCABLE: '사용 전(ISSUED) 쿠폰만 회수할 수 있어요.',
  COUPON_NOT_FOUND: '쿠폰을 찾을 수 없어요.',
  INVALID_REQUEST: INVALID_INPUT,
};

function run<State extends CouponActionState>(work: () => Promise<State>) {
  return runAdminAction({
    forbidden: '관리자만 처리할 수 있어요.',
    errors: CODE_MESSAGES,
    fallback: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
    work,
  });
}

const couponTarget = z.object({ id: positiveIdField });
const issuedCouponTarget = z.object({
  issuedCouponId: positiveIdField,
  definitionId: positiveIdField,
});

export async function createCouponAction(
  _state: CouponActionState,
  form: FormData,
): Promise<CouponActionState> {
  const result = await run(
    async (): Promise<
      CouponActionState | { message: ''; createdId: number }
    > => {
      const built = buildCouponBody(form);
      if (!built.ok) return { message: INVALID };
      const { id } = await createCoupon(built.body);
      revalidatePath('/admin/coupons');
      return { message: '', createdId: id };
    },
  );
  // redirect()는 오류처럼 던져지므로 runAdminAction 밖에서 호출한다.
  if ('createdId' in result) redirect(`/admin/coupons/${result.createdId}`);
  return result;
}

export async function updateCouponAction(
  _state: CouponActionState,
  form: FormData,
): Promise<CouponActionState> {
  return run(async () => {
    const target = couponTarget.safeParse(Object.fromEntries(form));
    const built = buildCouponBody(form);
    if (!target.success || !built.ok) return { message: INVALID };
    const { id } = target.data;
    // PATCH의 null은 "변경 없음"이라 비워서 보낼 수 없는 필드는 뺀다.
    const body = Object.fromEntries(
      Object.entries(built.body).filter(([, value]) => value !== null),
    );
    await updateCoupon(id, body);
    revalidatePath(`/admin/coupons/${id}`);
    revalidatePath('/admin/coupons');
    return { message: '쿠폰을 수정했어요.' };
  });
}

export async function stopCouponAction(
  _state: CouponActionState,
  form: FormData,
): Promise<CouponActionState> {
  return run(async () => {
    const target = couponTarget.safeParse(Object.fromEntries(form));
    if (!target.success) return { message: INVALID };
    const { id } = target.data;
    await stopCoupon(id);
    revalidatePath(`/admin/coupons/${id}`);
    revalidatePath('/admin/coupons');
    return { message: '쿠폰 발급을 중지했어요.' };
  });
}

export async function grantCouponsAction(
  _state: CouponActionState,
  form: FormData,
): Promise<CouponActionState> {
  return run(async () => {
    const target = couponTarget.safeParse(Object.fromEntries(form));
    const parsed = parseMemberIds(String(form.get('memberIds') ?? ''));
    if (!target.success) return { message: INVALID };
    const { id } = target.data;
    if (!parsed.ok)
      return {
        message:
          parsed.reason === 'TOO_MANY'
            ? '한 번에 최대 100명까지 지급할 수 있어요. (INVALID_REQUEST)'
            : '회원 ID를 숫자로 쉼표나 줄바꿈으로 구분해 입력해 주세요. (INVALID_REQUEST)',
      };
    const result = await grantCoupons(id, parsed.ids);
    revalidatePath(`/admin/coupons/${id}`);
    const claimed = result.alreadyClaimed.length
      ? ` / 이미 보유: ${result.alreadyClaimed.join(', ')}`
      : '';
    return {
      message: `지급 ${result.granted.length}명${result.granted.length ? ` (${result.granted.join(', ')})` : ''}${claimed}`,
    };
  });
}

export async function revokeCouponAction(
  _state: CouponActionState,
  form: FormData,
): Promise<CouponActionState> {
  return run(async () => {
    const target = issuedCouponTarget.safeParse(Object.fromEntries(form));
    if (!target.success) return { message: INVALID };
    const { issuedCouponId, definitionId } = target.data;
    await revokeIssuedCoupon(issuedCouponId);
    revalidatePath(`/admin/coupons/${definitionId}`);
    return { message: '회수했어요.' };
  });
}
