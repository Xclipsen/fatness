import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, CalendarDays, Flame, Info, ListFilter, Timer, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { deleteWorkoutHistory, fetchGyms, fetchWorkoutSequenceLogs } from "../../core/api/client";
import type { SetLogInput, WorkoutLog } from "../../core/models/types";

type HeatmapDay = {
  date: Date;
  key: string;
  count: number;
  minutes: number;
  cardioMinutes: number;
  inYear: boolean;
  label: string;
};

type HeatmapMonthLabel = {
  key: string;
  label: string;
  column: number;
};

const filterOptions = [
  { value: "30", label: "30 Tage" },
  { value: "90", label: "90 Tage" },
  { value: "365", label: "Jahr" },
  { value: "all", label: "Alles" }
] as const;

const weekdayLabels = ["Mo", "", "Mi", "", "Fr", "", "So"];
const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfWeek(date: Date) {
  const day = date.getDay() === 0 ? 7 : date.getDay();
  return addDays(startOfDay(date), 1 - day);
}

function formatDate(date: Date) {
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function workingSets(sets: SetLogInput[]) {
  return sets.filter((set) => set.setType === "working");
}

function setVolume(set: SetLogInput) {
  return (set.weightKg ?? 0) * (set.reps ?? 0);
}

function logVolume(log: WorkoutLog) {
  return log.exerciseLogs.reduce((sum, exerciseLog) => sum + workingSets(exerciseLog.sets).reduce((setSum, set) => setSum + setVolume(set), 0), 0);
}

function logWorkingSetCount(log: WorkoutLog) {
  return log.exerciseLogs.reduce((sum, exerciseLog) => sum + workingSets(exerciseLog.sets).length, 0);
}

function logCardioMinutes(log: WorkoutLog) {
  return (log.cardioLogs ?? []).reduce((sum, cardioLog) => sum + cardioLog.durationMinutes, 0);
}

function heatmapLevel(day: HeatmapDay) {
  if (day.count === 0) return 0;
  const baseLevel = day.minutes >= 90 ? 4 : day.minutes >= 60 ? 3 : day.minutes >= 30 ? 2 : 1;
  return Math.min(4, baseLevel + (day.cardioMinutes > 0 ? 1 : 0));
}

function buildYearHeatmap(logs: WorkoutLog[], year: number) {
  const yearStart = startOfDay(new Date(year, 0, 1));
  const yearEnd = startOfDay(new Date(year, 11, 31));
  const start = startOfWeek(yearStart);
  const grouped = new Map<string, { count: number; minutes: number; cardioMinutes: number }>();

  logs.forEach((log) => {
    const performedAt = new Date(log.performedAt);
    if (performedAt.getFullYear() !== year) return;
    const key = dateKey(performedAt);
    const current = grouped.get(key) ?? { count: 0, minutes: 0, cardioMinutes: 0 };
    grouped.set(key, {
      count: current.count + 1,
      minutes: current.minutes + (log.durationMinutes ?? 0),
      cardioMinutes: current.cardioMinutes + logCardioMinutes(log)
    });
  });

  const weeks = Array.from({ length: 53 }, (_, weekIndex) =>
    Array.from({ length: 7 }, (_, dayIndex): HeatmapDay => {
      const date = addDays(start, weekIndex * 7 + dayIndex);
      const key = dateKey(date);
      const value = grouped.get(key) ?? { count: 0, minutes: 0, cardioMinutes: 0 };
      const inYear = date >= yearStart && date <= yearEnd;
      const cardioLabel = value.cardioMinutes > 0 ? `, Cardio ${value.cardioMinutes} Min.` : "";
      return {
        date,
        key,
        count: value.count,
        minutes: value.minutes,
        cardioMinutes: value.cardioMinutes,
        inYear,
        label: `${formatDate(date)}: ${value.count} Training${value.count === 1 ? "" : "s"}, ${value.minutes} Min.${cardioLabel}`
      };
    })
  );

  const months = monthLabels.map((label, monthIndex): HeatmapMonthLabel => {
    const monthStart = startOfDay(new Date(year, monthIndex, 1));
    const column = Math.floor((startOfWeek(monthStart).getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1;
    return { key: `${year}-${monthIndex}`, label, column: Math.min(Math.max(column, 1), 53) };
  });

  return { weeks, months };
}

function countCurrentStreak(logs: WorkoutLog[]) {
  const uniqueDays = new Set(logs.map((log) => dateKey(new Date(log.performedAt))));
  let cursor = startOfDay(new Date());
  if (!uniqueDays.has(dateKey(cursor))) cursor = addDays(cursor, -1);

  let streak = 0;
  while (uniqueDays.has(dateKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function mostCommon(values: string[]) {
  const counts = values.reduce<Map<string, number>>((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map());
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
}

function leastCommon(values: string[]) {
  const counts = values.reduce<Map<string, number>>((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map());
  const meaningful = [...counts.entries()].filter(([, count]) => count > 0);
  return meaningful.sort((a, b) => a[1] - b[1])[0] ?? null;
}

function buildRecommendations(logs: WorkoutLog[]) {
  if (logs.length === 0) return ["Starte mit zwei festen Trainingstagen pro Woche, damit die Heatmap schnell ein Muster zeigt."];

  const now = Date.now();
  const last7 = logs.filter((log) => now - new Date(log.performedAt).getTime() <= 7 * 24 * 60 * 60 * 1000);
  const last28 = logs.filter((log) => now - new Date(log.performedAt).getTime() <= 28 * 24 * 60 * 60 * 1000);
  const focuses = logs.map((log) => log.trainingDay?.focus).filter((focus): focus is string => Boolean(focus));
  const favoriteFocus = mostCommon(focuses);
  const leastFocus = leastCommon(focuses);
  const averagePerWeek = last28.length / 4;
  const recommendations: string[] = [];

  if (last7.length === 0) {
    recommendations.push("Diese Woche fehlt noch ein Training. Plane die nächste Einheit, bevor der Streak abreißt.");
  } else if (averagePerWeek < 2) {
    recommendations.push("Deine letzten 4 Wochen liegen unter 2 Trainings pro Woche. Ein fester zweiter Slot würde die Konstanz deutlich erhöhen.");
  } else {
    recommendations.push(`Halte dein aktuelles Tempo: ${averagePerWeek.toFixed(1)} Trainings pro Woche in den letzten 4 Wochen.`);
  }

  if (favoriteFocus) {
    recommendations.push(`${favoriteFocus[0]} ist dein häufigster Fokus. Nutze die Übersicht dort für kleine Progressionssprünge statt große Gewichtssprünge.`);
  }

  if (leastFocus && favoriteFocus && leastFocus[0] !== favoriteFocus[0]) {
    recommendations.push(`${leastFocus[0]} kam zuletzt seltener vor. Setze diesen Fokus als nächste Ausgleichseinheit.`);
  }

  return recommendations.slice(0, 3);
}

export default function HistoryPage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<(typeof filterOptions)[number]["value"]>("90");
  const { data = [], isLoading, error } = useQuery({ queryKey: ["workoutSequenceLogs"], queryFn: fetchWorkoutSequenceLogs });
  const { data: gymsResult } = useQuery({ queryKey: ["gyms"], queryFn: fetchGyms });
  const activeGym = gymsResult?.gyms.find((gym) => gym.id === gymsResult.activeGymId) ?? null;
  const sortedLogs = useMemo(() => [...data].sort((a, b) => new Date(b.performedAt).getTime() - new Date(a.performedAt).getTime()), [data]);
  const heatmapYear = new Date().getFullYear();
  const filteredLogs = useMemo(() => {
    if (filter === "all") return sortedLogs;
    const cutoff = Date.now() - Number(filter) * 24 * 60 * 60 * 1000;
    return sortedLogs.filter((log) => new Date(log.performedAt).getTime() >= cutoff);
  }, [filter, sortedLogs]);
  const heatmap = useMemo(() => buildYearHeatmap(data, heatmapYear), [data, heatmapYear]);
  const recommendations = useMemo(() => buildRecommendations(sortedLogs), [sortedLogs]);
  const totalMinutes = data.reduce((sum, log) => sum + (log.durationMinutes ?? 0), 0);
  const totalCardioMinutes = data.reduce((sum, log) => sum + logCardioMinutes(log), 0);
  const totalVolume = data.reduce((sum, log) => sum + logVolume(log), 0);
  const totalWorkingSets = data.reduce((sum, log) => sum + logWorkingSetCount(log), 0);
  const heatmapWorkoutCount = data.filter((log) => new Date(log.performedAt).getFullYear() === heatmapYear).length;
  const streak = countCurrentStreak(data);
  const topTrainingDay = mostCommon(data.map((log) => log.trainingDay?.title ?? "Training"));
  const deleteMutation = useMutation({
    mutationFn: deleteWorkoutHistory,
    onSuccess: async () => {
      setMessage("Übersicht gelöscht.");
      await queryClient.invalidateQueries({ queryKey: ["workoutLogs"] });
      await queryClient.invalidateQueries({ queryKey: ["workoutSequenceLogs"] });
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Übersicht konnte nicht gelöscht werden")
  });

  return (
    <section className="page history-page">
      <p className="eyebrow">Übersicht</p>
      <div className="title-row">
        <div>
          <h1>Übersicht</h1>
          {activeGym ? <p className="studio-meta">Alle Studios · aktiv: {activeGym.name}</p> : null}
        </div>
        {data.length > 0 ? (
          <button
            className="small-link history-delete"
            disabled={deleteMutation.isPending}
            onClick={() => {
              setMessage("");
              if (window.confirm("Trainingshistorie für dieses Studio löschen?")) deleteMutation.mutate();
            }}
          >
            Löschen
          </button>
        ) : null}
      </div>

      {message ? <p className={message.includes("gelöscht") ? "success" : "error"}>{message}</p> : null}
      {isLoading ? <p className="muted">Trainings werden geladen...</p> : null}
      {error ? <p className="error">{error instanceof Error ? error.message : "Übersicht konnte nicht geladen werden"}</p> : null}
      {!isLoading && data.length === 0 ? <p className="notice">Noch keine Trainings eingetragen.</p> : null}

      <section className="history-heatmap" aria-label={`Trainings-Heatmap ${heatmapYear}`}>
        <div className="heatmap-summary">
          <h2>{heatmapYear}</h2>
          <strong>{heatmapWorkoutCount} Workouts</strong>
        </div>
        <div className="heatmap-shell">
          <div className="heatmap-weekdays" aria-hidden="true">
            {weekdayLabels.map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
          </div>
          <div className="heatmap-board">
            <div className="heatmap-months" aria-hidden="true">
              {heatmap.months.map((month) => (
                <span key={month.key} style={{ gridColumn: `${month.column} / span 3` }}>{month.label}</span>
              ))}
            </div>
            <div className="heatmap-grid">
              {heatmap.weeks.map((week) => (
                <div className="heatmap-week" key={week[0].key}>
                  {week.map((day) => (
                    <span
                      aria-label={day.label}
                      className={`heatmap-cell ${day.inYear ? "" : "outside-year"}`}
                      data-level={day.inYear ? heatmapLevel(day) : 0}
                      key={day.key}
                      title={day.label}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="heatmap-legend" aria-hidden="true">
          <span>Weniger</span>
          {[0, 1, 2, 3, 4].map((level) => <i data-level={level} key={level} />)}
          <span>Mehr</span>
        </div>
      </section>

      <div className="history-stats">
        <div>
          <CalendarDays size={18} />
          <span>Trainings</span>
          <strong>{data.length}</strong>
        </div>
        <div>
          <Flame size={18} />
          <span>Streak</span>
          <strong>{streak} Tage</strong>
        </div>
        <div>
          <Timer size={18} />
          <span>Zeit</span>
          <strong>{Math.round(totalMinutes / 60)} Std.</strong>
        </div>
        <div>
          <TrendingUp size={18} />
          <span>Arbeitssets</span>
          <strong>{totalWorkingSets}</strong>
        </div>
      </div>

      <section className="history-insights">
        <div>
          <Award size={18} />
          <span>Häufigster Tag</span>
          <strong>{topTrainingDay ? `${topTrainingDay[0]} (${topTrainingDay[1]}x)` : "Noch offen"}</strong>
        </div>
        <div>
          <Info size={18} />
          <span>Cardio</span>
          <strong>{totalCardioMinutes} Min.</strong>
        </div>
        <div>
          <TrendingUp size={18} />
          <span>Bewegtes Volumen</span>
          <strong>{Math.round(totalVolume).toLocaleString("de-DE")} kg</strong>
        </div>
      </section>

      <section className="recommendation-panel">
        <div className="section-heading">
          <h2>Empfehlungen</h2>
          <p>Aus deinen Trainings abgeleitet.</p>
        </div>
        <div className="recommendation-list">
          {recommendations.map((recommendation) => (
            <p key={recommendation}>{recommendation}</p>
          ))}
        </div>
      </section>

      <section>
        <div className="history-toolbar">
          <div>
            <h2>Einheiten</h2>
            <p>{filteredLogs.length} von {data.length} Trainings</p>
          </div>
          <label>
            <ListFilter size={16} />
            <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              {filterOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>

        <div className="day-list">
          {filteredLogs.map((log) => (
            <article className="day-panel history-log" key={log.id}>
              <div className="title-row">
                <div>
                  <h2>{log.trainingDay?.title ?? "Training"}</h2>
                  <p>{new Date(log.performedAt).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}</p>
                </div>
                <span>{log.durationMinutes ? `${log.durationMinutes} Min.` : "Keine Zeit"}</span>
              </div>
              <div className="history-log-meta">
                <span>{log.exerciseLogs.length} Übungen</span>
                {log.gym?.name ? <span>Studio {log.gym.name}</span> : null}
                <span>{logWorkingSetCount(log)} Arbeitssets</span>
                <span>{Math.round(logVolume(log)).toLocaleString("de-DE")} kg</span>
                {logCardioMinutes(log) > 0 ? <span>Cardio {logCardioMinutes(log)} Min.</span> : null}
              </div>
              {log.notes ? <p>{log.notes}</p> : null}
              {(log.cardioLogs ?? []).length > 0 ? (
                <div className="cardio-log-list">
                  {(log.cardioLogs ?? []).map((cardioLog) => (
                    <div className="plan-row" key={cardioLog.id}>
                      <strong>{cardioLog.activityType}</strong>
                      <span>{cardioLog.durationMinutes} Min.{cardioLog.notes ? ` | ${cardioLog.notes}` : ""}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {log.exerciseLogs.map((exerciseLog, exerciseIndex) => {
                const plannedExerciseName = log.trainingDay?.exercises?.[exerciseIndex]?.name;
                const sets = workingSets(exerciseLog.sets);
                return (
                  <div className="plan-row" key={exerciseLog.id}>
                    <strong>{exerciseLog.exercise?.name ?? exerciseLog.substitutionName ?? plannedExerciseName ?? "Übung"}</strong>
                    <span>
                      {sets.length > 0
                        ? sets.map((set) => `${set.weightKg ?? "-"}kg x ${set.reps ?? "-"}`).join(" / ")
                        : "Keine Arbeitssätze"}
                    </span>
                  </div>
                );
              })}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
