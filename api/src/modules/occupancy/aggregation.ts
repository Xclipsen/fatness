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

export function localTimeParts(date: Date, timezone: string) {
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
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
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

  const dailyGroups = new Map<string, { dayOfWeek: number; minuteOfDay: number; values: number[] }>();
  for (const observation of observations) {
    const local = localTimeParts(observation.observedAt, timezone);
    const minuteOfDay = Math.floor(local.minuteOfDay / bucketMinutes) * bucketMinutes;
    const key = `${local.dateKey}:${minuteOfDay}`;
    const group = dailyGroups.get(key) ?? { dayOfWeek: local.dayOfWeek, minuteOfDay, values: [] };
    group.values.push(observation.visitorCount);
    dailyGroups.set(key, group);
  }

  const historicalGroups = new Map<string, {
    dayOfWeek: number;
    minuteOfDay: number;
    dailyAverages: number[];
    rawValues: number[];
  }>();
  for (const dailyGroup of dailyGroups.values()) {
    const key = `${dailyGroup.dayOfWeek}:${dailyGroup.minuteOfDay}`;
    const historicalGroup = historicalGroups.get(key) ?? {
      dayOfWeek: dailyGroup.dayOfWeek,
      minuteOfDay: dailyGroup.minuteOfDay,
      dailyAverages: [],
      rawValues: []
    };
    historicalGroup.dailyAverages.push(
      dailyGroup.values.reduce((sum, value) => sum + value, 0) / dailyGroup.values.length
    );
    historicalGroup.rawValues.push(...dailyGroup.values);
    historicalGroups.set(key, historicalGroup);
  }

  return [...historicalGroups.values()]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.minuteOfDay - b.minuteOfDay)
    .map((group) => ({
      dayOfWeek: group.dayOfWeek,
      minuteOfDay: group.minuteOfDay,
      sampleCount: group.rawValues.length,
      averageVisitors: Math.round((group.dailyAverages.reduce((sum, value) => sum + value, 0) / group.dailyAverages.length) * 10) / 10,
      minimumVisitors: Math.min(...group.rawValues),
      maximumVisitors: Math.max(...group.rawValues)
    }));
}
