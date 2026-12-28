import { localTimeParts, type OccupancyObservation } from "./aggregation.js";

const WINDOW_MINUTES = 45;
const MINIMUM_DAYS = 3;
const MINUTE = 60_000;
const WEEK = 7 * 24 * 60 * MINUTE;

export type UsualOccupancy = { visitorCount: number; days: number };

/** Cheap sieve before the local time is worked out: whole weeks away, give or take the window and a clock change. */
function isWeeksAway(date: Date, now: Date) {
  const rest = Math.abs(now.getTime() - date.getTime()) % WEEK;
  return Math.min(rest, WEEK - rest) <= (WINDOW_MINUTES + 61) * MINUTE;
}

/**
 * What earlier days with the same local weekday looked like around this time of day. Each day counts once, however
 * often it was sampled. `null` until enough days are known.
 */
export function usualOccupancy(observations: OccupancyObservation[], timezone: string, now: Date): UsualOccupancy | null {
  const current = localTimeParts(now, timezone);
  const days = new Map<string, number[]>();
  for (const observation of observations.filter((each) => isWeeksAway(each.observedAt, now))) {
    const local = localTimeParts(observation.observedAt, timezone);
    if (local.dayOfWeek !== current.dayOfWeek || local.dateKey === current.dateKey) continue;
    if (Math.abs(local.minuteOfDay - current.minuteOfDay) > WINDOW_MINUTES) continue;
    days.set(local.dateKey, [...(days.get(local.dateKey) ?? []), observation.visitorCount]);
  }
  if (days.size < MINIMUM_DAYS) return null;

  const averages = [...days.values()].map((values) => values.reduce((sum, value) => sum + value, 0) / values.length);
  const average = averages.reduce((sum, value) => sum + value, 0) / averages.length;
  return { visitorCount: Math.round(average * 10) / 10, days: days.size };
}
