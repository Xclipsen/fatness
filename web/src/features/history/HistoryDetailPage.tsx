import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Clock3, Dumbbell, MoreVertical } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { deleteWorkoutLog, duplicateWorkoutLog, fetchWorkoutLog, updateWorkoutLog } from "../../core/api/client";
import type { SetLogInput, WorkoutLog } from "../../core/models/types";
import { ConfirmDialog, Dialog } from "../../core/ui/Dialog";
import { useToast } from "../../core/ui/Toast";
import "./history.css";

type WorkoutDraft = {
  performedAt: string;
  durationMinutes: number | null;
  notes: string;
  exerciseLogs: Array<{
    exerciseId: string | null;
    substitutionName: string | null;
    notes: string;
    sets: SetLogInput[];
  }>;
};

function toLocalDateTime(value: string) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function createDraft(log: WorkoutLog): WorkoutDraft {
  return {
    performedAt: toLocalDateTime(log.performedAt),
    durationMinutes: log.durationMinutes,
    notes: log.notes ?? "",
    exerciseLogs: log.exerciseLogs.map((exerciseLog) => ({
      exerciseId: exerciseLog.exercise?.id ?? null,
      substitutionName: exerciseLog.substitutionName,
      notes: exerciseLog.notes ?? "",
      sets: exerciseLog.sets.map((set) => ({ ...set }))
    }))
  };
}

function getExerciseName(log: WorkoutLog, index: number) {
  const exerciseLog = log.exerciseLogs[index];
  return exerciseLog.exercise?.name
    ?? exerciseLog.substitutionName
    ?? log.trainingDay?.exercises?.[index]?.name
    ?? `Übung ${index + 1}`;
}

function setTypeLabel(setType: SetLogInput["setType"]) {
  return { warmup: "Aufwärmen", working: "Arbeitssatz", drop: "Dropsatz", failure: "Muskelversagen" }[setType];
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);
}

function workoutStats(log: WorkoutLog) {
  const workingSets = log.exerciseLogs.flatMap((exercise) => exercise.sets).filter((set) => set.setType === "working");
  return {
    setCount: workingSets.length,
    volume: workingSets.reduce((sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0), 0),
    reps: workingSets.reduce((sum, set) => sum + (set.reps ?? 0), 0)
  };
}

export function HistoryDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const { data: log, isLoading, error } = useQuery({
    queryKey: ["workoutLog", id],
    queryFn: () => fetchWorkoutLog(id),
    enabled: Boolean(id)
  });

  useEffect(() => {
    if (log && !editOpen) setDraft(createDraft(log));
  }, [editOpen, log]);

  const updateMutation = useMutation({
    mutationFn: () => updateWorkoutLog(id, {
      performedAt: new Date(draft!.performedAt).toISOString(),
      durationMinutes: draft!.durationMinutes,
      notes: draft!.notes.trim() || null,
      exerciseLogs: draft!.exerciseLogs.map((exercise) => ({
        ...exercise,
        notes: exercise.notes.trim() || null
      }))
    }),
    onSuccess: async ({ workoutLog }) => {
      queryClient.setQueryData(["workoutLog", id], workoutLog);
      queryClient.setQueryData<WorkoutLog[]>(["workoutLogs"], (current) => current
        ? current
          .map((entry) => entry.id === workoutLog.id ? workoutLog : entry)
          .sort((left, right) => new Date(right.performedAt).getTime() - new Date(left.performedAt).getTime())
        : current);
      setEditOpen(false);
      showToast("Training gespeichert.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workoutLogs"] }),
        queryClient.invalidateQueries({ queryKey: ["exerciseProgress"] }),
        queryClient.invalidateQueries({ queryKey: ["progression"] })
      ]);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteWorkoutLog(id),
    onSuccess: async () => {
      queryClient.setQueryData<WorkoutLog[]>(["workoutLogs"], (current) => current?.filter((entry) => entry.id !== id));
      queryClient.removeQueries({ queryKey: ["workoutLog", id], exact: true });
      showToast("Training gelöscht.");
      navigate("/history", { replace: true });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workoutLogs"] }),
        queryClient.invalidateQueries({ queryKey: ["exerciseProgress"] }),
        queryClient.invalidateQueries({ queryKey: ["progression"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] })
      ]);
    }
  });
  const duplicateMutation = useMutation({
    mutationFn: () => duplicateWorkoutLog(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
      showToast("Workout mit den bisherigen Werten vorbereitet.");
      navigate("/log");
    },
    onError: (mutationError) => showToast(mutationError instanceof Error ? mutationError.message : "Workout konnte nicht vorbereitet werden.", "error")
  });

  function updateSet(exerciseIndex: number, setIndex: number, patch: Partial<SetLogInput>) {
    setDraft((current) => current ? {
      ...current,
      exerciseLogs: current.exerciseLogs.map((exercise, currentExerciseIndex) => currentExerciseIndex === exerciseIndex ? {
        ...exercise,
        sets: exercise.sets.map((set, currentSetIndex) => currentSetIndex === setIndex ? { ...set, ...patch } : set)
      } : exercise)
    } : current);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft?.performedAt || Number.isNaN(new Date(draft.performedAt).getTime())) {
      showToast("Bitte ein gültiges Datum angeben.", "error");
      return;
    }
    updateMutation.mutate();
  }

  function closeMenu() {
    menuRef.current?.removeAttribute("open");
  }

  function focusMenuTrigger() {
    menuRef.current?.querySelector<HTMLElement>("summary")?.focus();
  }

  if (isLoading) return <section className="page history-page"><p className="muted">Training wird geladen...</p></section>;
  if (error || !log) return (
    <section className="page history-page">
      <Link className="history-back" to="/history"><ArrowLeft size={18} />Zurück zum Verlauf</Link>
      <p className="error">{error instanceof Error ? error.message : "Training wurde nicht gefunden."}</p>
    </section>
  );

  const stats = workoutStats(log);
  const performedAt = new Date(log.performedAt);

  return (
    <section className="page history-page history-detail-page">
      <div className="history-detail-nav">
        <Link aria-label="Zurück zum Verlauf" className="history-back" to="/history"><ArrowLeft size={19} />Verlauf</Link>
        <details className="history-menu" ref={menuRef}>
          <summary aria-label="Weitere Aktionen"><MoreVertical size={20} /></summary>
          <div className="history-menu-items">
            <button onClick={() => { closeMenu(); updateMutation.reset(); setDraft(createDraft(log)); setEditOpen(true); }} type="button">Bearbeiten</button>
            <button disabled={duplicateMutation.isPending} onClick={() => duplicateMutation.mutate()} type="button">Als neues Workout</button>
            <button className="history-menu-danger" onClick={() => { closeMenu(); deleteMutation.reset(); setDeleteOpen(true); }} type="button">Löschen</button>
          </div>
        </details>
      </div>

      <p className="eyebrow">Training</p>
      <h1>{log.trainingDay?.title ?? "Freies Training"}</h1>
      <p className="history-detail-date"><CalendarDays size={16} />{performedAt.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</p>

      <div className="history-stats history-detail-stats">
        <span><Clock3 size={17} /><strong>{log.durationMinutes ?? "–"}</strong><small>Minuten</small></span>
        <span><Dumbbell size={17} /><strong>{stats.setCount}</strong><small>Arbeitssätze</small></span>
        <span><strong>{formatNumber(stats.volume)}</strong><small>kg Volumen</small></span>
        <span><strong>{stats.reps}</strong><small>Wiederholungen</small></span>
      </div>

      {log.notes ? <div className="history-notes"><strong>Notizen</strong><p>{log.notes}</p></div> : null}

      <div className="history-detail-exercises">
        {log.exerciseLogs.map((exercise, exerciseIndex) => (
          <article className="history-exercise" key={exercise.id}>
            <div className="history-exercise-heading">
              <span>{exerciseIndex + 1}</span>
              <div><h2>{getExerciseName(log, exerciseIndex)}</h2>{exercise.notes ? <p>{exercise.notes}</p> : null}</div>
            </div>
            <div className="history-set-table">
              <div className="history-set-header"><span>Satz</span><span>Gewicht</span><span>Wdh.</span></div>
              {exercise.sets.map((set, setIndex) => (
                <div className="history-set-row" key={`${set.setType}-${set.setNumber}-${setIndex}`}>
                  <span><strong>{set.setNumber}</strong><small>{setTypeLabel(set.setType)}</small></span>
                  <span>{set.weightKg == null ? "–" : `${formatNumber(set.weightKg)} kg`}</span>
                  <span>{set.reps ?? "–"}</span>
                </div>
              ))}
              {exercise.sets.length === 0 ? <p className="muted">Keine Sätze erfasst.</p> : null}
            </div>
          </article>
        ))}
      </div>

      <Dialog onAfterClose={focusMenuTrigger} onClose={() => setEditOpen(false)} open={editOpen} pending={updateMutation.isPending} title="Training bearbeiten">
        {draft ? (
          <form aria-busy={updateMutation.isPending || undefined} className="history-edit-form" onChange={() => {
            if (updateMutation.error) updateMutation.reset();
          }} onSubmit={submit}>
            <div className="history-edit-basics">
              <label>Datum und Uhrzeit<input disabled={updateMutation.isPending} required type="datetime-local" value={draft.performedAt} onChange={(event) => setDraft({ ...draft, performedAt: event.target.value })} /></label>
              <label>Dauer in Minuten<input disabled={updateMutation.isPending} inputMode="numeric" min="1" type="number" value={draft.durationMinutes ?? ""} onChange={(event) => setDraft({ ...draft, durationMinutes: event.target.value === "" ? null : Number(event.target.value) })} /></label>
            </div>
            <label>Trainingsnotiz<textarea disabled={updateMutation.isPending} rows={3} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
            <div className="history-edit-exercises">
              {draft.exerciseLogs.map((exercise, exerciseIndex) => (
                <fieldset key={log.exerciseLogs[exerciseIndex].id}>
                  <legend>{getExerciseName(log, exerciseIndex)}</legend>
                  <label>Übungsnotiz<textarea disabled={updateMutation.isPending} rows={2} value={exercise.notes} onChange={(event) => setDraft({
                    ...draft,
                    exerciseLogs: draft.exerciseLogs.map((item, index) => index === exerciseIndex ? { ...item, notes: event.target.value } : item)
                  })} /></label>
                  <div className="history-edit-sets">
                    {exercise.sets.map((set, setIndex) => (
                      <div className="history-edit-set" key={`${set.setType}-${set.setNumber}-${setIndex}`}>
                        <span><strong>{set.setNumber}</strong><small>{setTypeLabel(set.setType)}</small></span>
                        <label>kg<input disabled={updateMutation.isPending} inputMode="decimal" min="0" step="0.1" type="number" value={set.weightKg ?? ""} onChange={(event) => updateSet(exerciseIndex, setIndex, { weightKg: event.target.value === "" ? null : Number(event.target.value) })} /></label>
                        <label>Wdh.<input disabled={updateMutation.isPending} inputMode="numeric" min="1" step="1" type="number" value={set.reps ?? ""} onChange={(event) => updateSet(exerciseIndex, setIndex, { reps: event.target.value === "" ? null : Number(event.target.value) })} /></label>
                      </div>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            {updateMutation.error ? (
              <p className="error" role="alert">{updateMutation.error instanceof Error ? updateMutation.error.message : "Training konnte nicht gespeichert werden."}</p>
            ) : null}
            <div className="dialog-actions history-edit-actions">
              <button className="secondary-button" disabled={updateMutation.isPending} onClick={() => setEditOpen(false)} type="button">Abbrechen</button>
              <button disabled={updateMutation.isPending} type="submit">{updateMutation.isPending ? "Speichert..." : "Speichern"}</button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <ConfirmDialog
        confirmLabel="Training löschen"
        description="Dieses Training und alle erfassten Sätze werden dauerhaft gelöscht."
        error={deleteMutation.error instanceof Error ? deleteMutation.error.message : deleteMutation.error ? "Training konnte nicht gelöscht werden." : undefined}
        onAfterClose={focusMenuTrigger}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
        open={deleteOpen}
        pending={deleteMutation.isPending}
        pendingLabel="Wird gelöscht …"
        title="Training löschen?"
      />
    </section>
  );
}

export default HistoryDetailPage;
