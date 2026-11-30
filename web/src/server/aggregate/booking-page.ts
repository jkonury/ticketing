import 'server-only';
import { getPerformance, getSchedule, getSeats } from '@/server/api/catalog';
import { optional } from './section';

const VENUE_TIMEOUT_MS = 1500;

export async function getBookingPage(id: number) {
  const scheduleWithVenue = getSchedule(id).then(async (schedule) => {
    const performance = await optional(
      getPerformance(schedule.performanceId, VENUE_TIMEOUT_MS),
      true,
    );
    return {
      id: schedule.id,
      performanceTitle: schedule.performanceTitle,
      startsAt: schedule.startsAt,
      performance:
        performance.status === 'ok'
          ? { id: performance.data.id, venueName: performance.data.venueName }
          : undefined,
    };
  });
  const [schedule, seats] = await Promise.all([
    scheduleWithVenue,
    getSeats(id),
  ]);
  return { schedule, seats };
}
