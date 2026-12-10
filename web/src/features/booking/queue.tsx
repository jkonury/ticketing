'use client';

import { useCallback, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Poster } from '@/components/ui/poster';
import { formatSeoul } from '@/lib/datetime';
import { InlineError, LoadingState } from '@/components/ui/feedback';
import { bffErrorCode } from '@/features/bff/client';
import { useBffCall } from '@/features/bff/use-bff-call';
import {
  useEventStream,
  type StreamState,
} from '@/features/stream/use-event-stream';
import {
  admissionSchema,
  queueSchema,
  type Admission,
  type AdmissionResetReason,
  type Schedule,
} from './booking-shared';
import { bookingError } from './error-messages';
import { useAbortableLoad } from './use-abortable-load';

/** 내 앞에 남은 인원. 순번은 1부터 시작한다. */
export function aheadOf(position: number) {
  return Math.max(position - 1, 0);
}

/** 처음 받은 순번 대비 진행률(0~100). */
export function progressOf(initial: number, position: number) {
  if (initial <= 1) return position <= 1 ? 100 : 0;
  const done = (initial - Math.max(position, 1)) / (initial - 1);
  return Math.round(Math.min(Math.max(done, 0), 1) * 100);
}

const ANNOUNCE_INTERVAL_MS = 10_000;
const SHOW_QUEUE_DELAY_MS = 1600;

/** 대기열 화면의 단계. 한 번에 하나만 가능하다. */
type QueueFlow =
  | { phase: 'registering' }
  | { phase: 'waiting'; showQueue: boolean }
  | { phase: 'removed' }
  | { phase: 'error'; message: string };

function ConnectionNotice({
  state,
  onRestart,
}: {
  state: StreamState;
  onRestart: () => void;
}) {
  if (state === 'open') return null;
  if (state === 'failed')
    return (
      <InlineError role="alert">
        대기열 연결에 실패했어요.{' '}
        <Button variant="secondary" onClick={onRestart}>
          다시 연결
        </Button>
      </InlineError>
    );
  return (
    <p role="status" className="text-caption text-fg-muted">
      {state === 'reconnecting'
        ? '대기열에 다시 연결하고 있어요. 순번이 오래되었을 수 있어요.'
        : '대기열에 연결하고 있어요.'}
    </p>
  );
}

export function Queue({
  schedule,
  onAdmitted,
  returnReason,
}: {
  schedule: Schedule;
  onAdmitted: (admission: Admission | null) => void;
  returnReason?: AdmissionResetReason;
}) {
  const scheduleId = schedule.id;
  const [flow, setFlow] = useState<QueueFlow>({ phase: 'registering' });
  const [position, setPosition] = useState<number | null>(null);
  const [initial, setInitial] = useState<number | null>(null);
  const [announced, setAnnounced] = useState<number | null>(null);
  const latest = useRef<number | null>(null);
  const stopWaitingTimers = useRef<(() => void) | null>(null);
  const call = useBffCall();
  if (initial === null && position !== null) setInitial(position);
  const updatePosition = useCallback((next: number | null) => {
    latest.current = next;
    setPosition(next);
  }, []);
  const register = useCallback(
    async (signal: AbortSignal) => {
      try {
        const data = await call(`/api/queues/${scheduleId}/entries`, 'POST');
        if (signal.aborted) return;
        const entry = queueSchema.parse(data);
        if (entry.status === 'ADMITTED') {
          onAdmitted(admissionSchema.parse(entry));
          return;
        }
        if (entry.status === 'NOT_REQUIRED') {
          onAdmitted(null);
          return;
        }
        updatePosition(entry.position ?? null);
        setFlow({ phase: 'waiting', showQueue: false });
        setAnnounced(latest.current);
        stopWaitingTimers.current?.();
        const announce = setInterval(
          () => setAnnounced(latest.current),
          ANNOUNCE_INTERVAL_MS,
        );
        const show = setTimeout(
          () =>
            setFlow((current) =>
              current.phase === 'waiting'
                ? { phase: 'waiting', showQueue: true }
                : current,
            ),
          SHOW_QUEUE_DELAY_MS,
        );
        stopWaitingTimers.current = () => {
          clearInterval(announce);
          clearTimeout(show);
        };
      } catch (failure) {
        if (signal.aborted) return;
        setFlow({
          phase: 'error',
          message: bookingError(bffErrorCode(failure)),
        });
      }
    },
    [scheduleId, call, onAdmitted, updatePosition],
  );
  const load = useCallback(
    (signal: AbortSignal, reason: 'mount' | 'retry') => {
      // 화면을 떠나면 순번 안내 타이머도 멈춘다. 다시 줄 설 때는 register가 먼저 멈춘다.
      if (reason === 'mount')
        signal.addEventListener('abort', () => stopWaitingTimers.current?.(), {
          once: true,
        });
      return register(signal);
    },
    [register],
  );
  const { ref: queueRef, retry: registerAgain } = useAbortableLoad(load);
  function showRemoved() {
    close();
    stopWaitingTimers.current?.();
    setFlow({ phase: 'removed' });
  }
  const { state, close, restart } = useEventStream({
    request: { kind: 'queue', scheduleId },
    enabled: flow.phase === 'waiting',
    async beforeReconnect(signal) {
      try {
        const data = await call(`/api/queues/${scheduleId}/entries/me`, 'GET');
        if (signal.aborted) return;
        const entry = queueSchema.parse(data);
        if (entry.status === 'ADMITTED') {
          const admission = admissionSchema.parse(entry);
          close();
          onAdmitted(admission);
        } else {
          updatePosition(entry.position ?? null);
        }
      } catch (failure) {
        if (
          !signal.aborted &&
          bffErrorCode(failure) === 'QUEUE_ENTRY_NOT_FOUND'
        )
          showRemoved();
      }
    },
    handlers: {
      position(data) {
        const parsed = z.object({ position: z.number() }).safeParse(data);
        if (parsed.success) updatePosition(parsed.data.position);
      },
      admitted(data) {
        const parsed = admissionSchema.safeParse(data);
        if (parsed.success) {
          close();
          onAdmitted(parsed.data);
        }
      },
      removed: showRemoved,
    },
  });
  const connected = state === 'open';
  const showQueue = flow.phase === 'waiting' && flow.showQueue;
  const checking =
    flow.phase === 'registering' ||
    (flow.phase === 'waiting' && !flow.showQueue);
  const percent =
    position !== null && initial !== null ? progressOf(initial, position) : 0;
  return (
    <Card
      ref={queueRef}
      padding="lg"
      className="mx-auto grid w-full max-w-md gap-4 shadow-float"
    >
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <div className="w-12 shrink-0">
          <Poster
            id={schedule.performance?.id ?? schedule.id}
            title={schedule.performanceTitle}
            imageUrl={schedule.performance?.posterUrl}
            className="rounded-control"
          />
        </div>
        <div className="min-w-0">
          <p className="font-bold break-keep wrap-anywhere">
            {schedule.performanceTitle}
          </p>
          <p className="text-caption text-fg-muted">
            <time dateTime={schedule.startsAt}>
              {formatSeoul(schedule.startsAt)}
            </time>
          </p>
        </div>
      </div>
      {returnReason && (
        <p
          role="status"
          className="rounded-control bg-warning-soft p-3 text-body text-warning-strong"
        >
          {returnReason === 'ADMISSION_TOKEN_INVALID'
            ? '입장 시간이 지나 대기열로 돌아왔어요'
            : '입장이 필요해 대기열로 돌아왔어요'}
        </p>
      )}
      <p role="status" className="sr-only">
        {showQueue && announced !== null
          ? `현재 대기 순번은 ${announced}번이에요. 내 앞에 ${aheadOf(announced)}명이 있어요.`
          : ''}
      </p>
      {checking && <LoadingState label="입장을 확인하고 있어요." />}
      {showQueue && (
        <>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-heading font-bold text-fg">대기열</h2>
            <Badge tone={connected ? 'success' : 'warning'}>
              {connected ? '연결됨' : '다시 연결 중'}
            </Badge>
          </div>
          {position === null ? (
            <LoadingState label="순번을 확인하고 있어요." className="py-4" />
          ) : (
            <div className="grid gap-1 text-center">
              <span className="text-caption text-fg-muted">내 대기 순번</span>
              <span
                key={position}
                data-testid="queue-position"
                className="text-display font-bold text-brand tabular-nums motion-safe:animate-value-swap"
              >
                {position}
              </span>
              <span className="text-body text-fg">
                내 앞에 {aheadOf(position)}명이 있어요
              </span>
            </div>
          )}
          <div
            role="progressbar"
            aria-label="대기 진행률"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-pill bg-line"
          >
            <div
              className="h-full min-w-3 rounded-pill bg-brand transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="flex items-start gap-2 rounded-control bg-canvas p-3 text-caption text-fg-muted">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            새로고침하면 순번이 뒤로 밀릴 수 있어요.
          </p>
        </>
      )}
      {flow.phase === 'waiting' && (
        <ConnectionNotice state={state} onRestart={restart} />
      )}
      {flow.phase === 'removed' && (
        <>
          <p>대기열에서 제외되었어요.</p>
          <div>
            <Button
              onClick={() => {
                setFlow({ phase: 'registering' });
                registerAgain();
              }}
            >
              다시 줄 서기
            </Button>
          </div>
        </>
      )}
      {flow.phase === 'error' && (
        <InlineError role="alert">{flow.message}</InlineError>
      )}
    </Card>
  );
}
