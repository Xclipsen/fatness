export type OccupancyObservation = {
  observedAt: Date;
  visitorCount: number;
};

export type HistoricalOccupancyBucket = {
  dayOfWeek: number;
  minuteOfDay: number;
  sampleCount: number;
  averageVisitors: number;
  minimumVisitors: number;
  maximumVisitors: number;
};

function localTimeParts(date: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const sundayBasedDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  return {
    dayOfWeek: sundayBasedDay === 0 ? 7 : sundayBasedDay,
    minuteOfDay: hour * 60 + minute
  };
}

export function aggregateHistoricalOccupancy(
  observations: OccupancyObservation[],
  timezone: string,
  bucketMinutes: number
): HistoricalOccupancyBucket[] {
  // Fail early for invalid stored timezone values rather than silently aggregating in UTC.
  new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date(0));

  const groups = new Map<string, { dayOfWeek: number; minuteOfDay: number; values: number[] }>();
  for (const observation of observations) {
    const local = localTimeParts(observation.observedAt, timezone);
    const minuteOfDay = Math.floor(local.minuteOfDay / bucketMinutes) * bucketMinutes;
    const key = `${local.dayOfWeek}:${minuteOfDay}`;
    const group = groups.get(key) ?? { dayOfWeek: local.dayOfWeek, minuteOfDay, values: [] };
    group.values.push(observation.visitorCount);
    groups.set(key, group);
  }

  return [...groups.values()]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.minuteOfDay - b.minuteOfDay)
    .map((group) => ({
      dayOfWeek: group.dayOfWeek,
      minuteOfDay: group.minuteOfDay,
      sampleCount: group.values.length,
      averageVisitors: Math.round((group.values.reduce((sum, value) => sum + value, 0) / group.values.length) * 10) / 10,
      minimumVisitors: Math.min(...group.values),
      maximumVisitors: Math.max(...group.values)
    }));
}
