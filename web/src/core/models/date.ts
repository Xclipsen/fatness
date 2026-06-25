import type { TrainingDay, Weekday } from "./types";

const weekdays: Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function currentWeekday(date = new Date()): Weekday {
  return weekdays[date.getDay()];
}

export function todayTrainingDay(days: TrainingDay[], date = new Date()) {
  const weekday = currentWeekday(date);
  return days.find((day) => day.weekday === weekday) ?? null;
}

export function nextTrainingDay(days: TrainingDay[], completedWorkoutCount: number) {
  const sortedDays = [...days].sort((a, b) => a.sortOrder - b.sortOrder);
  if (sortedDays.length === 0) return null;
  return sortedDays[completedWorkoutCount % sortedDays.length];
}

export function restTime(category: string) {
  void category;
  return "3 Min.";
}

export function warmupRestTime() {
  return "90 Sek.";
}

export function weekdayLabel(weekday: Weekday) {
  const labels: Record<Weekday, string> = {
    monday: "Montag",
    tuesday: "Dienstag",
    wednesday: "Mittwoch",
    thursday: "Donnerstag",
    friday: "Freitag",
    saturday: "Samstag",
    sunday: "Sonntag"
  };
  return labels[weekday];
}
