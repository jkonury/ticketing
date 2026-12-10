'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { changeMemberRole, roleSchema } from '@/server/api/admin';
import { runAdminAction } from './admin-action';

export type RoleChangeState = { message: string };
const schema = z.object({
  memberId: z.coerce.number().int().positive(),
  role: roleSchema,
});

const errors = {
  LAST_ADMIN: '마지막 관리자의 역할은 변경할 수 없어요.',
  MEMBER_NOT_FOUND: '회원을 찾을 수 없어요.',
};

export async function changeRoleAction(
  _state: RoleChangeState,
  form: FormData,
): Promise<RoleChangeState> {
  return runAdminAction({
    forbidden: '관리자만 변경할 수 있어요.',
    errors,
    fallback: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
    work: async () => {
      const parsed = schema.safeParse(Object.fromEntries(form));
      if (!parsed.success)
        return { message: '입력 내용을 확인해 주세요. (INVALID_REQUEST)' };
      const member = await changeMemberRole(
        parsed.data.memberId,
        parsed.data.role,
      );
      revalidatePath('/admin/members');
      return {
        message: `${member.email}의 역할을 ${member.role}로 변경했어요.`,
      };
    },
  });
}
