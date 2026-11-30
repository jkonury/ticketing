'use client';

import { useActionState, useState, useSyncExternalStore } from 'react';
import { FormMessage } from '@/components/form-message';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { instantToSeoulLocal } from '@/lib/datetime';
import { changeQueueWindowAction } from './queue-window-actions';

type Window = { startsAt: string; endsAt: string };

const subscribeToHydration = () => () => {};

function QueueWindowFields({ window }: { window: Window | null }) {
  const [startsAt, setStartsAt] = useState(
    window ? instantToSeoulLocal(window.startsAt) : '',
  );
  const [endsAt, setEndsAt] = useState(
    window ? instantToSeoulLocal(window.endsAt) : '',
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="시작 시각" required>
        {(control) => (
          <Input
            {...control}
            type="datetime-local"
            name="startsAt"
            value={startsAt}
            onChange={(event) => setStartsAt(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="종료 시각" required>
        {(control) => (
          <Input
            {...control}
            type="datetime-local"
            name="endsAt"
            value={endsAt}
            onChange={(event) => setEndsAt(event.currentTarget.value)}
          />
        )}
      </Field>
    </div>
  );
}

export function QueueWindowForm({
  performanceId,
  scheduleId,
  window,
}: {
  performanceId: number;
  scheduleId: number;
  window: Window | null;
}) {
  const [state, action, pending] = useActionState(changeQueueWindowAction, {
    message: '',
  });
  // 하이드레이션 전에 입력하면 제어 필드가 초기값으로 돌아갈 수 있다.
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  return (
    <form action={action} className="grid gap-3" aria-busy={pending}>
      <input type="hidden" name="performanceId" value={performanceId} />
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <fieldset disabled={!hydrated || pending} className="grid gap-3">
        <legend className="sr-only">대기열 적용 기간</legend>
        <QueueWindowFields
          key={window ? `${window.startsAt}/${window.endsAt}` : 'none'}
          window={window}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="intent" value="save" disabled={pending}>
            기간 저장
          </Button>
          {window && (
            <Button
              type="submit"
              name="intent"
              value="clear"
              variant="secondary"
              formNoValidate
              disabled={pending}
            >
              기간 해제
            </Button>
          )}
        </div>
      </fieldset>
      {state.ok ? (
        <p role="status" className="text-body">
          {state.message}
        </p>
      ) : (
        <FormMessage message={state.message} />
      )}
    </form>
  );
}
