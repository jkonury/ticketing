import 'server-only';
// 핵심: 공연 정보. 부가: 잔여 좌석, 내 예매, 좌석 배치 요약.
import { getPerformance, getSeats } from '@/server/api/catalog';
import { getAvailability, getBookings } from '@/server/api/booking';
import { getCurrentUser } from '@/server/auth/current-user';
import { optional } from './section';
type LayoutSeat = { section: string; grade: string };

/** 첫 회차의 좌석 목록에서 공연장 구역 수·좌석 수와 등급별 구역을 계산한다. 구역은 처음 나온 순서를 따른다. */
function summarizeLayout(seats: LayoutSeat[]) {
  const sections = new Set<string>();
  const gradeSections = new Map<string, Set<string>>();
  for (const seat of seats) {
    sections.add(seat.section);
    const found = gradeSections.get(seat.grade) ?? new Set<string>();
    found.add(seat.section);
    gradeSections.set(seat.grade, found);
  }
  return {
    sectionCount: sections.size,
    seatCount: seats.length,
    gradeSections: [...gradeSections].map(([grade, found]) => ({
      grade,
      sections: [...found],
    })),
  };
}

export async function getPerformanceDetail(id: number) {
  const performance = await getPerformance(id);
  const firstSchedule = performance.schedules[0];
  const [availability, mine, layout] = await Promise.all([
    optional(getAvailability(performance.schedules.map((item) => item.id))),
    (async () => {
      const user = await getCurrentUser();
      if (!user || user.role !== 'USER') return null;
      return optional(getBookings({ performanceId: id, timeoutMs: 2000 }));
    })(),
    // 회차가 없으면 좌석 배치도 없다. 조회 실패는 빈 값과 구분해 unavailable로 둔다.
    firstSchedule
      ? optional(getSeats(firstSchedule.id).then(summarizeLayout))
      : null,
  ]);
  return {
    id: performance.id,
    title: performance.title,
    description: performance.description,
    genre: performance.genre,
    posterUrl: performance.posterUrl,
    venue: { id: performance.venueId, name: performance.venueName },
    prices: performance.prices.map((item) => ({
      grade: item.grade,
      price: item.price,
    })),
    schedules: performance.schedules.map((item) => ({
      id: item.id,
      startsAt: item.startsAt,
    })),
    availability,
    layout,
    mine:
      mine &&
      (mine.status === 'ok'
        ? {
            status: 'ok' as const,
            data: {
              hasBooking: mine.data.items.length > 0,
              statuses: mine.data.items.map((item) => item.status),
            },
          }
        : mine),
  };
}
export type PerformanceDetailView = Awaited<
  ReturnType<typeof getPerformanceDetail>
>;
