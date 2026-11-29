'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { RoleForm } from './role-form';
import { SuspensionForm } from './suspension-form';

export function MemberActions({
  id,
  name,
  email,
  role,
  suspended,
}: {
  id: number;
  name: string;
  email: string;
  role: string;
  suspended: boolean;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" aria-label={`${email} 회원 관리`}>
          관리
        </Button>
      </DialogTrigger>
      <DialogContent title={`${name} 회원 관리`} description={email}>
        <div className="grid gap-4">
          <RoleForm key={role} memberId={id} role={role} />
          {(role !== 'ADMIN' || suspended) && (
            <SuspensionForm
              key={String(suspended)}
              id={id}
              target="member"
              name={email}
              suspended={suspended}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
