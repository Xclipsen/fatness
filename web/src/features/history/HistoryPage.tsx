import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, Clock3, Dumbbell } from "lucide-react";
import { Link } from "react-router-dom";
import { fetchWorkoutLogs } from "../../core/api/client";
import type { WorkoutLog } from "../../core/models/types";
import "./history.css";

function exerciseName(log: WorkoutLog, exerciseIndex: number) {
  const exerciseLog = log.exerciseLogs[exerciseIndex];
  return exerciseLog.exercise?.name
    ?? exerciseLog.substitutionName
    ?? log.trainingDay?.exercises?.[exerciseIndex]?.name
    ?? "Übung";
}

function workingSets(log: WorkoutLog) {
  return log.exerciseLogs.flatMap((exerciseLog) => exerciseLog.sets).filter((set) => set.setType === "working");
}

function workingVolume(log: WorkoutLog) {
  return workingSets(log).reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0);
}

function topExercises(log: WorkoutLog) {
  return log.exerciseLogs
    .map((exerciseLog, index) => ({
      name: exerciseName(log, index),
      volume: exerciseLog.sets
        .filter((set) => set.setType === "working")
        .reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0)
    }))
    .sort((left, right) => right.volume - left.volume)
    .slice(0, 3);
}

function formatVolume(value: number) {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);
}

type HeatmapDay = {
  date: Date;
  dateKey: string;
  workoutCount: number;
  durationMinutes: number | null;
  level: 0 | 1 | 2 | 3 | 4;
  inRange: boolean;
};

function localDateKey(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function localDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function addDays(value: Date, amount: number) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + amount);
}

function mondayOnOrBefore(value: Date) {
  const sundayBasedDay = value.getDay();
  return addDays(value, -(sundayBasedDay === 0 ? 6 : sundayBasedDay - 1));
}

export function buildWorkoutHeatmap(logs: WorkoutLog[], endValue = new Date()) {
  const end = localDay(endValue);
  const start = addDays(end, -364);
  const gridStart = mondayOnOrBefore(start);
  const gridEnd = addDays(mondayOnOrBefore(end), 6);
  const workoutsByDate = new Map<string, { workoutCount: number; durations: number[] }>();

  for (const log of logs) {
    const performedAt = new Date(log.performedAt);
    const performedDay = localDay(performedAt);
    if (performedDay < start || performedDay > end) continue;
    const key = localDateKey(performedDay);
    const entry = workoutsByDate.get(key) ?? { workoutCount: 0, durations: [] };
    entry.workoutCount += 1;
    if (log.durationMinutes !== null) entry.durations.push(log.durationMinutes);
    workoutsByDate.set(key, entry);
  }

  const durationByDate = new Map<string, number>();
  for (const [key, entry] of workoutsByDate) {
    if (entry.durations.length > 0) durationByDate.set(key, entry.durations.reduce((sum, duration) => sum + duration, 0));
  }
  const sortedDurations = [...durationByDate.values()].sort((left, right) => left - right);
  const levelForDuration = (duration: number): 1 | 2 | 3 | 4 => {
    let rank = 0;
    for (const candidate of sortedDurations) {
      if (candidate > duration) break;
      rank += 1;
    }
    return Math.max(1, Math.ceil((rank / sortedDurations.length) * 4)) as 1 | 2 | 3 | 4;
  };

  const weeks: HeatmapDay[][] = [];
  for (let weekStart = gridStart; weekStart <= gridEnd; weekStart = addDays(weekStart, 7)) {
    const week = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(weekStart, index);
      const dateKey = localDateKey(date);
      const workout = workoutsByDate.get(dateKey);
      const durationMinutes = durationByDate.get(dateKey) ?? null;
      const inRange = date >= start && date <= end;
      return {
        date,
        dateKey,
        workoutCount: workout?.workoutCount ?? 0,
        durationMinutes,
        level: durationMinutes === null ? 0 : levelForDuration(durationMinutes),
        inRange
      } satisfies HeatmapDay;
    });
    weeks.push(week);
  }

  return {
    weeks,
    workoutCount: [...workoutsByDate.values()].reduce((sum, entry) => sum + entry.workoutCount, 0),
    totalDurationMinutes: [...durationByDate.values()].reduce((sum, duration) => sum + duration, 0)
  };
}

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${remainingMinutes} Min.`;
  if (remainingMinutes === 0) return `${hours} Std.`;
  return `${hours} Std. ${remainingMinutes} Min.`;
}

function WorkoutHeatmap({ logs }: { logs: WorkoutLog[] }) {
  const heatmap = buildWorkoutHeatmap(logs);

  return (
    <figure className="history-heatmap">
      <div className="history-heatmap-heading">
        <div>
          <span>Trainingszeit</span>
          <strong>Letzte 12 Monate</strong>
        </div>
        <span>{heatmap.workoutCount} Trainings</span>
      </div>
      <div className="history-heatmap-chart">
        <div className="history-heatmap-days" aria-hidden="true">
          <span />
          <span>Mo</span>
          <span />
          <span>Mi</span>
          <span />
          <span>Fr</span>
          <span />
          <span />
        </div>
        <div className="history-heatmap-scroll">
          <div
            className="history-heatmap-weeks"
            role="img"
            aria-label={`${heatmap.workoutCount} Trainings mit insgesamt ${durationLabel(heatmap.totalDurationMinutes)} in den letzten 12 Monaten. Dunkleres Grün bedeutet längere Trainingszeit.`}
            style={{ gridTemplateColumns: `repeat(${heatmap.weeks.length}, minmax(0, 1fr))` }}
          >
            {heatmap.weeks.map((week) => {
              const monthStart = week.find((day) => day.date.getDate() === 1);
              return (
                <div className="history-heatmap-week" key={week[0].dateKey}>
                  <span className="history-heatmap-month">{monthStart ? monthStart.date.toLocaleDateString("de-DE", { month: "short" }) : ""}</span>
                  {week.map((day) => {
                    const date = day.date.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
                    const detail = day.workoutCount === 0
                      ? "Kein Training"
                      : day.durationMinutes === null
                        ? `${day.workoutCount} Training${day.workoutCount === 1 ? "" : "s"}, keine Dauer erfasst`
                        : `${day.workoutCount} Training${day.workoutCount === 1 ? "" : "s"}, ${durationLabel(day.durationMinutes)}`;
                    return (
                      <span
                        className={`history-heatmap-cell level-${day.level}${day.workoutCount > 0 && day.durationMinutes === null ? " is-unknown" : ""}${!day.inRange ? " is-outside" : ""}`}
                        title={`${date}: ${detail}`}
                        key={day.dateKey}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <figcaption>
        <span>{durationLabel(heatmap.totalDurationMinutes)} erfasst</span>
        <span className="history-heatmap-legend"><span>Kürzer</span><i className="level-1" /><i className="level-2" /><i className="level-3" /><i className="level-4" /><span>Länger</span></span>
      </figcaption>
    </figure>
  );
}

export default function HistoryPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });

  return (
    <section className="page history-page">
      <p className="eyebrow">Logbuch</p>
      <h1>Verlauf</h1>
      {isLoading ? <p className="muted">Trainings werden geladen...</p> : null}
      {error ? <p className="error">{error instanceof Error ? error.message : "Verlauf konnte nicht geladen werden"}</p> : null}
      {!isLoading && !error && data.length === 0 ? <p className="notice">Noch keine Trainings eingetragen.</p> : null}
      {!isLoading && !error && data.length > 0 ? <WorkoutHeatmap logs={data} /> : null}
      <div className="history-list">
        {data.map((log) => {
          const date = new Date(log.performedAt);
          const sets = workingSets(log).length;
          const exercises = topExercises(log);
          return (
            <Link aria-label={`${log.trainingDay?.title ?? "Training"} vom ${date.toLocaleDateString("de-DE")} öffnen`} className="history-card" key={log.id} to={`/history/${log.id}`}>
              <div className="history-card-heading">
                <div>
                  <h2>{log.trainingDay?.title ?? "Freies Training"}</h2>
                  <span className="history-date"><CalendarDays size={14} />{date.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</span>
                </div>
                <ChevronRight aria-hidden="true" size={20} />
              </div>
              <div className="history-stats history-stats-compact">
                <span><Clock3 size={15} /><strong>{log.durationMinutes ?? "–"}</strong> Min.</span>
                <span><Dumbbell size={15} /><strong>{sets}</strong> Arbeitssätze</span>
                <span><strong>{formatVolume(workingVolume(log))}</strong> kg Volumen</span>
              </div>
              {exercises.length > 0 ? (
                <div className="history-exercise-preview">
                  {exercises.map((exercise, exerciseIndex) => (
                    <span key={`${exercise.name}-${exerciseIndex}`}>{exercise.name}{exercise.volume > 0 ? ` · ${formatVolume(exercise.volume)} kg` : ""}</span>
                  ))}
                </div>
              ) : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
