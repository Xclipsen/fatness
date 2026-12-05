export const weekdayKeys = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday"
] as const;

export type WeekdayKey = (typeof weekdayKeys)[number];

const dateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseDateKey(value: string) {
  if (!dateKeyPattern.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function toDateKey(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export function weekdayForDate(value: Date): WeekdayKey {
  return weekdayKeys[(value.getUTCDay() + 6) % 7];
}

export function weekDateKeys(monday: Date) {
  return weekdayKeys.map((weekday, index) => {
    const date = new Date(monday);
    date.setUTCDate(monday.getUTCDate() + index);
    return { date: date.toISOString().slice(0, 10), weekday };
  });
}
