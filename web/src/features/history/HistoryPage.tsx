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

export default function HistoryPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });

  return (
    <section className="page history-page">
      <p className="eyebrow">Logbuch</p>
      <h1>Verlauf</h1>
      {isLoading ? <p className="muted">Trainings werden geladen...</p> : null}
      {error ? <p className="error">{error instanceof Error ? error.message : "Verlauf konnte nicht geladen werden"}</p> : null}
      {!isLoading && !error && data.length === 0 ? <p className="notice">Noch keine Trainings eingetragen.</p> : null}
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
