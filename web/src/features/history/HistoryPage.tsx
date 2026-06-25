import { useQuery } from "@tanstack/react-query";
import { fetchWorkoutLogs } from "../../core/api/client";

export default function HistoryPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });

  return (
    <section className="page">
      <p className="eyebrow">Logbuch</p>
      <h1>Verlauf</h1>
      {isLoading ? <p className="muted">Trainings werden geladen...</p> : null}
      {error ? <p className="error">{error instanceof Error ? error.message : "Verlauf konnte nicht geladen werden"}</p> : null}
      {!isLoading && data.length === 0 ? <p className="notice">Noch keine Trainings eingetragen.</p> : null}
      <div className="day-list">
        {data.map((log) => (
          <article className="day-panel" key={log.id}>
            <div className="title-row">
              <h2>{new Date(log.performedAt).toLocaleDateString()}</h2>
              <span>{log.durationMinutes ? `${log.durationMinutes} Min.` : "Keine Zeit"}</span>
            </div>
            {log.notes ? <p>{log.notes}</p> : null}
            {log.exerciseLogs.map((exerciseLog, exerciseIndex) => {
              const plannedExerciseName = log.trainingDay?.exercises?.[exerciseIndex]?.name;
              return (
                <div className="plan-row" key={exerciseLog.id}>
                  <strong>{exerciseLog.exercise?.name ?? exerciseLog.substitutionName ?? plannedExerciseName ?? "Übung"}</strong>
                  <span>
                    {exerciseLog.sets
                      .filter((set) => set.setType === "working")
                      .map((set) => `${set.weightKg ?? "-"}kg x ${set.reps ?? "-"}`)
                      .join(" / ")}
                  </span>
                </div>
              );
            })}
          </article>
        ))}
      </div>
    </section>
  );
}
