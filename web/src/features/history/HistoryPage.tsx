import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { deleteWorkoutHistory, fetchWorkoutLogs } from "../../core/api/client";

export default function HistoryPage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const { data = [], isLoading, error } = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });
  const deleteMutation = useMutation({
    mutationFn: deleteWorkoutHistory,
    onSuccess: async () => {
      setMessage("Historie gelöscht.");
      await queryClient.invalidateQueries({ queryKey: ["workoutLogs"] });
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Historie konnte nicht gelöscht werden")
  });

  return (
    <section className="page">
      <p className="eyebrow">Logbuch</p>
      <h1>Verlauf</h1>
      {data.length > 0 ? (
        <button
          className="danger"
          disabled={deleteMutation.isPending}
          onClick={() => {
            setMessage("");
            if (window.confirm("Komplette Trainingshistorie löschen?")) deleteMutation.mutate();
          }}
        >
          Historie löschen
        </button>
      ) : null}
      {message ? <p className={message.includes("gelöscht") ? "success" : "error"}>{message}</p> : null}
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
