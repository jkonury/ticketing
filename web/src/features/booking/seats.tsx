'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { seatGradeColors } from '@/lib/seat-grade';
import { useEventStream } from '@/features/stream/use-event-stream';
import {
  bookingSchema,
  call,
  changeSchema,
  codeOf,
  errorSchema,
  snapshotSchema,
  seatName,
  SEAT_LIMIT,
  SEAT_LIMIT_MESSAGE,
  type Admission,
  type AdmissionResetReason,
  type Schedule,
  type Seat,
  type SeatStatus,
} from './booking-shared';
import { bookingError } from './error-messages';
import { SeatGrid } from './seat-grid';
import { SeatSummary } from './seat-summary';

function conflictNotice(seats: Seat[], ids: ReadonlySet<number>) {
  const names = seats.filter((seat) => ids.has(seat.seatId)).map(seatName);
  return names.length
    ? `${names.join(', ')} 좌석은 이미 선점됐거나 판매됐어요.`
    : bookingError('SEAT_ALREADY_HELD');
}

export function Seats({
  schedule,
  seats,
  admission,
  onBooking,
  onReset,
}: {
  schedule: Schedule;
  seats: Seat[];
  admission: Admission | null;
  onBooking: (bookingId: number) => void;
  onReset: (reason: AdmissionResetReason) => void;
}) {
  const scheduleId = schedule.id;
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [statuses, setStatuses] = useState<Record<number, SeatStatus>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [flashing, setFlashing] = useState<ReadonlySet<number>>(new Set());
  const key = useRef<string | null>(null);
  const selection = useRef<number[]>([]);
  const submitting = useRef(false);
  const router = useRouter();
  const updateSelection = useCallback((ids: number[]) => {
    selection.current = ids;
    key.current = null;
    setSelected(ids);
    setNotice((current) => (current === SEAT_LIMIT_MESSAGE ? '' : current));
  }, []);
  const removeConflicts = useCallback(
    (ids: ReadonlySet<number>) => {
      const current = selection.current;
      const remaining = current.filter((id) => !ids.has(id));
      if (remaining.length !== current.length) updateSelection(remaining);
    },
    [updateSelection],
  );
  const apply = useCallback(
    (changes: { seatId: number; status: SeatStatus }[]) => {
      setStatuses((current) => ({
        ...current,
        ...Object.fromEntries(
          changes.map((item) => [item.seatId, item.status]),
        ),
      }));
      const unavailable = new Set(
        changes
          .filter((item) => item.status !== 'AVAILABLE')
          .map((item) => item.seatId),
      );
      const conflicts = new Set(
        selection.current.filter((id) => unavailable.has(id)),
      );
      if (conflicts.size > 0) {
        removeConflicts(conflicts);
        setNotice(conflictNotice(seats, conflicts));
      }
    },
    [removeConflicts, seats],
  );
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const clearFlashTimersRef = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const active = timers.current;
    return () => {
      active.forEach(clearTimeout);
      active.clear();
    };
  }, []);
  // 다른 사용자가 선점한 좌석을 잠깐 강조한다. 움직임은 CSS의 motion-safe가 맡는다.
  const flash = useCallback((ids: number[]) => {
    setFlashing((current) => new Set([...current, ...ids]));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setFlashing((current) => {
        const next = new Set(current);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }, 1500);
    timers.current.add(timer);
  }, []);
  const { state, restart, attach } = useEventStream({
    request: { kind: 'seats', scheduleId },
    freshSnapshot: true,
    onDisconnect: () => setHasSnapshot(false),
    handlers: {
      snapshot(data) {
        const parsed = snapshotSchema.safeParse(data);
        if (parsed.success) {
          apply(parsed.data.seats);
          setHasSnapshot(true);
        }
      },
      seat(data) {
        const parsed = changeSchema.safeParse(data);
        if (parsed.success && parsed.data.status === 'HELD')
          flash(parsed.data.seatIds);
        if (parsed.success)
          apply(
            parsed.data.seatIds.map((seatId) => ({
              seatId,
              status: parsed.data.status,
            })),
          );
      },
    },
  });
  const ready = state === 'open' && hasSnapshot;
  const connectionStatus = ready
    ? '실시간 좌석 현황'
    : state === 'failed'
      ? '실시간 좌석 현황을 연결하지 못했어요.'
      : state === 'reconnecting'
        ? '실시간 좌석 현황에 다시 연결하고 있어요.'
        : '좌석 현황을 확인하고 있어요.';
  async function submit() {
    const requested = selection.current;
    if (!ready || requested.length === 0 || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setNotice('');
    key.current ??= crypto.randomUUID();
    try {
      const booking = bookingSchema.parse(
        await call('/api/bookings', 'POST', {
          scheduleId,
          seatIds: requested,
          admissionToken: admission?.admissionToken,
          idempotencyKey: key.current,
        }),
      );
      onBooking(booking.bookingId);
    } catch (error) {
      submitting.current = false;
      setPending(false);
      const code = codeOf(error);
      const parsed = errorSchema.safeParse(error);
      if (code === 'SESSION_EXPIRED') router.push('/login');
      if (
        code === 'ADMISSION_TOKEN_INVALID' ||
        code === 'ADMISSION_TOKEN_REQUIRED'
      ) {
        onReset(code);
        return;
      }
      if (
        code === 'SEAT_ALREADY_HELD' &&
        parsed.success &&
        parsed.data.seatIds
      ) {
        const ids = new Set(parsed.data.seatIds);
        const conflicts = new Set(requested.filter((id) => ids.has(id)));
        removeConflicts(conflicts);
        setNotice(conflictNotice(seats, conflicts));
        return;
      }
      setNotice(bookingError(code));
    }
  }
  const grades = useMemo(() => seatGradeColors(seats), [seats]);
  const gradeColors = useMemo(
    () => new Map(grades.map(({ grade, color }) => [grade, color])),
    [grades],
  );
  const chosen = seats.filter((seat) => selected.includes(seat.seatId));
  const toggle = useCallback(
    (seat: Seat) => {
      if (submitting.current) return;
      const current = selection.current;
      const isSelected = current.includes(seat.seatId);
      if (!isSelected && current.length >= SEAT_LIMIT) {
        setNotice(SEAT_LIMIT_MESSAGE);
        return;
      }
      updateSelection(
        isSelected
          ? current.filter((id) => id !== seat.seatId)
          : [...current, seat.seatId],
      );
    },
    [updateSelection],
  );
  const syncSummaryHeight = useCallback((element: HTMLElement | null) => {
    const container = element?.parentElement;
    if (!element || !container || typeof ResizeObserver === 'undefined') return;
    const measure = () =>
      container.style.setProperty(
        '--seat-summary-height',
        `${element.offsetHeight}px`,
      );
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => {
      observer.disconnect();
      container.style.removeProperty('--seat-summary-height');
    };
  }, []);
  const remove = (seat: Seat) => {
    if (
      !ready ||
      submitting.current ||
      !selection.current.includes(seat.seatId)
    )
      return;
    toggle(seat);
  };
  return (
    <div
      ref={clearFlashTimersRef}
      className="grid grid-cols-[minmax(0,1fr)] gap-4 pb-[calc(var(--seat-summary-height,8rem)+1rem)] lg:grid-cols-[minmax(0,7fr)_minmax(18rem,3fr)] lg:items-start lg:pb-0"
    >
      <Card
        ref={(element) => attach(element)}
        padding="none"
        className="grid grid-cols-[minmax(0,1fr)] gap-4 overflow-visible! p-4 lg:p-6"
      >
        <h2 className="text-heading font-bold text-fg">좌석 선택</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" className="text-caption font-semibold text-fg-muted">
            {connectionStatus}
          </p>
          {state === 'failed' && (
            <Button variant="secondary" onClick={restart}>
              다시 연결
            </Button>
          )}
        </div>
        <SeatGrid
          seats={seats}
          grades={grades}
          colors={gradeColors}
          statuses={statuses}
          selected={selected}
          flashing={flashing}
          interactive={ready && !pending}
          onToggle={toggle}
        />
      </Card>
      <SeatSummary
        schedule={schedule}
        seats={chosen}
        colors={gradeColors}
        ready={ready}
        pending={pending}
        notice={notice}
        onRemove={remove}
        onSubmit={() => void submit()}
        summaryRef={syncSummaryHeight}
      />
    </div>
  );
}
