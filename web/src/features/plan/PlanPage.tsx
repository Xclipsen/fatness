import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Dumbbell,
  FileJson2,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2
} from "lucide-react";
import { type DragEvent, type FormEvent, type KeyboardEvent, useEffect, useMemo, useState } from "react";
import {
  activateTrainingPlan,
  addExercise,
  addTrainingDay,
  createTrainingPlan,
  deleteExercise,
  deleteTrainingDay,
  deleteTrainingPlan,
  duplicateExercise,
  fetchTrainingPlan,
  fetchTrainingPlans,
  importTrainingPlan,
  reorderExercises,
  reorderTrainingDays,
  updateExercise,
  updateTrainingDay,
  updateTrainingPlan,
  type ExercisePayload
} from "../../core/api/client";
import { orderedWeekdays, weekdayLabel } from "../../core/models/date";
import type { Exercise, TrainingDay, TrainingPlan, TrainingPlanImport, Weekday } from "../../core/models/types";
import { ConfirmDialog, Dialog } from "../../core/ui/Dialog";
import { useToast } from "../../core/ui/Toast";
import fallbackPlan from "../../data/training_plan.json";
import { PlanImportDialog, trainingPlanImportPrompt } from "./PlanImportDialog";
import { formatTrainingPlanExport } from "./planExport";
import "./plan.css";

const emptyExercise: ExercisePayload = {
  name: "",
  warmupSets: 1,
  warmupReps: 10,
  workingSets: 3,
  repMin: 8,
  repMax: 12
};

type ConfirmTarget =
  | { kind: "plan"; id: string; name: string }
  | { kind: "day"; id: string; name: string }
  | { kind: "exercise"; id: string; name: string }
  | null;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function payloadFromExercise(exercise: Exercise): ExercisePayload {
  return {
    name: exercise.name,
    warmupSets: exercise.warmup.sets,
    warmupReps: exercise.warmup.reps,
    workingSets: exercise.workingSets,
    repMin: exercise.repRange.min,
    repMax: exercise.repRange.max
  };
}

function moveItem<T>(items: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function NumberStepper({
  label,
  value,
  min,
  max,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const setValue = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  return (
    <label className="plan-stepper-field">
      <span>{label}</span>
      <span className="plan-stepper">
        <button aria-label={`${label} verringern`} disabled={value <= min} onClick={() => setValue(value - 1)} type="button">−</button>
        <input
          aria-label={label}
          inputMode="numeric"
          max={max}
          min={min}
          onChange={(event) => setValue(Number(event.target.value) || min)}
          type="number"
          value={value}
        />
        <button aria-label={`${label} erhöhen`} disabled={value >= max} onClick={() => setValue(value + 1)} type="button">+</button>
      </span>
    </label>
  );
}

function ExerciseDialog({
  day,
  exercise,
  open,
  pending,
  onClose,
  onSubmit
}: {
  day: TrainingDay | null;
  exercise: Exercise | null;
  open: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (payload: ExercisePayload) => void;
}) {
  const [draft, setDraft] = useState<ExercisePayload>({ ...emptyExercise });

  useEffect(() => {
    if (open) setDraft(exercise ? payloadFromExercise(exercise) : { ...emptyExercise });
  }, [exercise, open]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.name.trim() || draft.repMin > draft.repMax) return;
    onSubmit({ ...draft, name: draft.name.trim() });
  }

  return (
    <Dialog onClose={onClose} open={open} title={exercise ? "Übung bearbeiten" : "Übung hinzufügen"}>
      <form className="plan-dialog-form" onSubmit={submit}>
        <p className="plan-dialog-context">{day?.title}</p>
        <label>
          Name
          <input autoFocus maxLength={120} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required value={draft.name} />
        </label>
        <div className="plan-stepper-grid">
          <NumberStepper label="Arbeitssätze" max={10} min={1} onChange={(workingSets) => setDraft((current) => ({ ...current, workingSets }))} value={draft.workingSets} />
          <NumberStepper label="Min. Wdh." max={100} min={1} onChange={(repMin) => setDraft((current) => ({ ...current, repMin }))} value={draft.repMin} />
          <NumberStepper label="Max. Wdh." max={100} min={1} onChange={(repMax) => setDraft((current) => ({ ...current, repMax }))} value={draft.repMax} />
          <NumberStepper label="Aufwärmsätze" max={5} min={0} onChange={(warmupSets) => setDraft((current) => ({ ...current, warmupSets }))} value={draft.warmupSets} />
          <NumberStepper label="Aufwärm-Wdh." max={50} min={1} onChange={(warmupReps) => setDraft((current) => ({ ...current, warmupReps }))} value={draft.warmupReps} />
        </div>
        {draft.repMin > draft.repMax ? <p className="plan-form-error">Minimale Wiederholungen dürfen nicht größer als maximale sein.</p> : null}
        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} type="button">Abbrechen</button>
          <button disabled={pending || !draft.name.trim() || draft.repMin > draft.repMax} type="submit">Speichern</button>
        </div>
      </form>
    </Dialog>
  );
}

function DayDialog({
  day,
  usedWeekdays,
  open,
  pending,
  onClose,
  onSubmit
}: {
  day: TrainingDay | null;
  usedWeekdays: Set<Weekday>;
  open: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (draft: { title: string; focus: string; weekday: Weekday | null }) => void;
}) {
  const [title, setTitle] = useState("");
  const [focus, setFocus] = useState("");
  const [weekday, setWeekday] = useState<Weekday | "">("");

  useEffect(() => {
    if (open) {
      setTitle(day?.title ?? "");
      setFocus(day?.focus ?? "");
      setWeekday(day?.weekday ?? "");
    }
  }, [day, open]);

  return (
    <Dialog onClose={onClose} open={open} title={day ? "Trainingstag bearbeiten" : "Trainingstag hinzufügen"}>
      <form
        className="plan-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim() && focus.trim()) onSubmit({ title: title.trim(), focus: focus.trim(), weekday: weekday || null });
        }}
      >
        <label>Titel<input autoFocus maxLength={100} onChange={(event) => setTitle(event.target.value)} required value={title} /></label>
        <label>Fokus<input maxLength={160} onChange={(event) => setFocus(event.target.value)} placeholder="z. B. Brust & Rücken" required value={focus} /></label>
        <label>
          Wochentag
          <select onChange={(event) => setWeekday(event.target.value as Weekday | "")} value={weekday}>
            <option value="">Nicht fest eingeplant</option>
            {orderedWeekdays.map((value) => (
              <option disabled={usedWeekdays.has(value)} key={value} value={value}>{weekdayLabel(value)}</option>
            ))}
          </select>
        </label>
        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} type="button">Abbrechen</button>
          <button disabled={pending || !title.trim() || !focus.trim()} type="submit">Speichern</button>
        </div>
      </form>
    </Dialog>
  );
}

function PlanNameDialog({
  initialName,
  open,
  pending,
  title,
  onClose,
  onSubmit
}: {
  initialName: string;
  open: boolean;
  pending: boolean;
  title: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  useEffect(() => {
    if (open) setName(initialName);
  }, [initialName, open]);

  return (
    <Dialog onClose={onClose} open={open} title={title}>
      <form
        className="plan-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSubmit(name.trim());
        }}
      >
        <label>Planname<input autoFocus maxLength={80} onChange={(event) => setName(event.target.value)} required value={name} /></label>
        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} type="button">Abbrechen</button>
          <button disabled={pending || !name.trim()} type="submit">Speichern</button>
        </div>
      </form>
    </Dialog>
  );
}

function presetLabel(exercise: Exercise) {
  const presets = [...(exercise.setPresets ?? [])]
    .filter((item) => item.weightKg !== null || item.reps !== null)
    .sort((a, b) => (a.setType === "working" ? 1 : 0) - (b.setType === "working" ? 1 : 0) || a.setNumber - b.setNumber);
  const preset = presets[presets.length - 1];
  if (!preset) return "Noch kein letzter Wert";
  const weight = preset.weightKg === null ? "– kg" : `${preset.weightKg} kg`;
  const reps = preset.reps === null ? "– Wdh." : `${preset.reps} Wdh.`;
  return `Zuletzt ${weight} · ${reps}`;
}

export default function PlanPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [planDialog, setPlanDialog] = useState<"create" | "rename" | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [dayDialog, setDayDialog] = useState<{ day: TrainingDay | null } | null>(null);
  const [exerciseDialog, setExerciseDialog] = useState<{ day: TrainingDay; exercise: Exercise | null } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>(null);
  const [draggedDayId, setDraggedDayId] = useState<string | null>(null);
  const [draggedExercise, setDraggedExercise] = useState<{ dayId: string; exerciseId: string } | null>(null);

  const { data: fallbackDays = fallbackPlan as TrainingDay[] } = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const { data: plansResult, isLoading: plansLoading } = useQuery({ queryKey: ["trainingPlans"], queryFn: fetchTrainingPlans });
  const plans = plansResult?.plans ?? [];
  const activePlanId = plansResult?.activeTrainingPlanId ?? null;
  const personalPlans = plans.filter((plan) => !plan.isTemplate);
  const templatePlans = plans.filter((plan) => plan.isTemplate);
  const selectedPlan = useMemo<TrainingPlan | null>(
    () => plans.find((plan) => plan.id === selectedPlanId) ?? plans.find((plan) => plan.id === activePlanId) ?? personalPlans[0] ?? templatePlans[0] ?? null,
    [activePlanId, personalPlans, plans, selectedPlanId, templatePlans]
  );
  const displayedDays = selectedPlan?.days ?? fallbackDays;
  const editable = Boolean(selectedPlan && !selectedPlan.isTemplate);

  useEffect(() => {
    if (!selectedPlanId && selectedPlan) setSelectedPlanId(selectedPlan.id);
  }, [selectedPlan, selectedPlanId]);

  async function invalidatePlans() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["trainingPlans"] }),
      queryClient.invalidateQueries({ queryKey: ["trainingPlan"] }),
      queryClient.invalidateQueries({ queryKey: ["activeWorkout"] })
    ]);
  }

  const createPlanMutation = useMutation({
    mutationFn: ({ name, sourcePlanId }: { name: string; sourcePlanId?: string }) => createTrainingPlan({ name, sourcePlanId }),
    onSuccess: async (result) => {
      setSelectedPlanId(result.plan.id);
      setPlanDialog(null);
      showToast("Plan erstellt.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Plan konnte nicht erstellt werden."), "error")
  });
  const importPlanMutation = useMutation({
    mutationFn: (plan: TrainingPlanImport) => importTrainingPlan(plan),
    onSuccess: async (result) => {
      setSelectedPlanId(result.plan.id);
      setImportDialogOpen(false);
      showToast("Plan importiert.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Plan konnte nicht importiert werden."), "error")
  });
  const renamePlanMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => updateTrainingPlan(id, { name }),
    onSuccess: async () => {
      setPlanDialog(null);
      showToast("Plan umbenannt.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Plan konnte nicht umbenannt werden."), "error")
  });
  const activateMutation = useMutation({
    mutationFn: activateTrainingPlan,
    onSuccess: async () => {
      showToast("Plan ist jetzt aktiv.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Plan konnte nicht aktiviert werden."), "error")
  });
  const deletePlanMutation = useMutation({
    mutationFn: deleteTrainingPlan,
    onSuccess: async () => {
      setConfirmTarget(null);
      setSelectedPlanId(null);
      showToast("Plan gelöscht.");
      await invalidatePlans();
    }
  });
  const saveDayMutation = useMutation({
    mutationFn: ({ planId, dayId, draft }: { planId: string; dayId?: string; draft: { title: string; focus: string; weekday: Weekday | null } }) =>
      dayId ? updateTrainingDay(dayId, draft) : addTrainingDay(planId, draft),
    onSuccess: async () => {
      setDayDialog(null);
      showToast("Trainingstag gespeichert.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Trainingstag konnte nicht gespeichert werden."), "error")
  });
  const deleteDayMutation = useMutation({
    mutationFn: deleteTrainingDay,
    onSuccess: async () => {
      setConfirmTarget(null);
      showToast("Trainingstag gelöscht.");
      await invalidatePlans();
    }
  });
  const saveExerciseMutation = useMutation({
    mutationFn: ({ dayId, exerciseId, payload }: { dayId: string; exerciseId?: string; payload: ExercisePayload }) =>
      exerciseId ? updateExercise(exerciseId, payload) : addExercise(dayId, payload),
    onSuccess: async () => {
      setExerciseDialog(null);
      showToast("Übung gespeichert.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Übung konnte nicht gespeichert werden."), "error")
  });
  const duplicateExerciseMutation = useMutation({
    mutationFn: duplicateExercise,
    onSuccess: async () => {
      showToast("Übung dupliziert.");
      await invalidatePlans();
    },
    onError: (error) => showToast(errorMessage(error, "Übung konnte nicht dupliziert werden."), "error")
  });
  const deleteExerciseMutation = useMutation({
    mutationFn: deleteExercise,
    onSuccess: async () => {
      setConfirmTarget(null);
      setExerciseDialog(null);
      showToast("Übung gelöscht.");
      await invalidatePlans();
    }
  });
  const reorderDaysMutation = useMutation({
    mutationFn: ({ planId, dayIds }: { planId: string; dayIds: string[] }) => reorderTrainingDays(planId, dayIds),
    onSuccess: invalidatePlans,
    onError: (error) => showToast(errorMessage(error, "Trainingstage konnten nicht sortiert werden."), "error")
  });
  const reorderExercisesMutation = useMutation({
    mutationFn: ({ dayId, exerciseIds }: { dayId: string; exerciseIds: string[] }) => reorderExercises(dayId, exerciseIds),
    onSuccess: invalidatePlans,
    onError: (error) => showToast(errorMessage(error, "Übungen konnten nicht sortiert werden."), "error")
  });

  function reorderDay(fromId: string, toId: string) {
    if (!selectedPlan || !editable || reorderDaysMutation.isPending) return;
    const ids = displayedDays.map((day) => day.id).filter((id): id is string => Boolean(id));
    if (ids.length !== displayedDays.length) return;
    const next = moveItem(ids, ids.indexOf(fromId), ids.indexOf(toId));
    if (next !== ids) reorderDaysMutation.mutate({ planId: selectedPlan.id, dayIds: next });
  }

  function reorderExercise(day: TrainingDay, fromId: string, toId: string) {
    if (!day.id || !editable || reorderExercisesMutation.isPending) return;
    const ids = day.exercises.map((exercise) => exercise.id).filter((id): id is string => Boolean(id));
    if (ids.length !== day.exercises.length) return;
    const next = moveItem(ids, ids.indexOf(fromId), ids.indexOf(toId));
    if (next !== ids) reorderExercisesMutation.mutate({ dayId: day.id, exerciseIds: next });
  }

  function moveDay(day: TrainingDay, offset: number) {
    const index = displayedDays.indexOf(day);
    const target = displayedDays[index + offset];
    if (day.id && target?.id) reorderDay(day.id, target.id);
  }

  function moveExercise(day: TrainingDay, exercise: Exercise, offset: number) {
    const index = day.exercises.indexOf(exercise);
    const target = day.exercises[index + offset];
    if (exercise.id && target?.id) reorderExercise(day, exercise.id, target.id);
  }

  function keyboardOpen(event: KeyboardEvent<HTMLDivElement>, day: TrainingDay, exercise: Exercise) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setExerciseDialog({ day, exercise });
    }
  }

  function openDeleteConfirm(target: Exclude<ConfirmTarget, null>) {
    deletePlanMutation.reset();
    deleteDayMutation.reset();
    deleteExerciseMutation.reset();
    setConfirmTarget(target);
  }

  const confirmCopy = confirmTarget;
  const confirmDescription = confirmCopy?.kind === "plan"
    ? `„${confirmCopy.name}“ wird gelöscht. Dieser Vorgang kann nicht rückgängig gemacht werden.`
    : confirmCopy?.kind === "day"
      ? `Der Trainingstag „${confirmCopy.name}“ wird mit allen Übungen gelöscht.`
      : confirmCopy
        ? `Die Übung „${confirmCopy.name}“ wird aus diesem Trainingstag gelöscht.`
        : "";
  const confirmError = confirmCopy?.kind === "plan" && deletePlanMutation.error
    ? errorMessage(deletePlanMutation.error, "Plan konnte nicht gelöscht werden.")
    : confirmCopy?.kind === "day" && deleteDayMutation.error
      ? errorMessage(deleteDayMutation.error, "Trainingstag konnte nicht gelöscht werden.")
      : confirmCopy?.kind === "exercise" && deleteExerciseMutation.error
        ? errorMessage(deleteExerciseMutation.error, "Übung konnte nicht gelöscht werden.")
        : undefined;

  return (
    <section className="page plan-v2">
      <header className="plan-page-header">
        <div>
          <p className="eyebrow">Pläne verwalten</p>
          <h1>Trainingsplan</h1>
        </div>
        <div className="plan-header-actions">
          <button aria-label="Trainingsplan aus JSON importieren" className="plan-import-button" onClick={() => setImportDialogOpen(true)} type="button"><FileJson2 size={18} /> Import</button>
          <button aria-label="Neuen Plan anlegen" className="plan-add-button" onClick={() => setPlanDialog("create")} type="button"><Plus size={19} /> Plan</button>
        </div>
      </header>

      <section className="plan-switcher" aria-label="Plan auswählen">
        <div className="plan-select-wrap">
          <Dumbbell aria-hidden="true" size={19} />
          {plans.length ? (
            <>
              <select
                aria-label="Trainingsplan"
                disabled={plansLoading}
                onChange={(event) => setSelectedPlanId(event.target.value)}
                value={selectedPlan?.id ?? ""}
              >
                {personalPlans.length ? <optgroup label="Meine Pläne">{personalPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</optgroup> : null}
                {templatePlans.length ? <optgroup label="Vorlagen">{templatePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</optgroup> : null}
              </select>
              <ChevronDown aria-hidden="true" size={18} />
            </>
          ) : <strong className="plan-offline-title">{plansLoading ? "Pläne werden geladen …" : "Gespeicherter Plan"}</strong>}
        </div>
        {selectedPlan ? (
          <div className="plan-selected-meta">
            <div className="plan-badges">
              {selectedPlan.id === activePlanId ? <span className="plan-badge plan-badge-active"><Check size={13} /> Aktiv</span> : null}
              {selectedPlan.isTemplate ? <span className="plan-badge">Vorlage</span> : <span className="plan-badge">Persönlich</span>}
            </div>
            <details className="plan-overflow">
              <summary aria-label="Planaktionen"><MoreHorizontal size={21} /></summary>
              <div className="plan-menu">
                {!selectedPlan.isTemplate ? <button onClick={() => setPlanDialog("rename")} type="button"><Pencil size={17} /> Umbenennen</button> : null}
                <button onClick={() => createPlanMutation.mutate({ name: `${selectedPlan.name} Kopie`, sourcePlanId: selectedPlan.id })} type="button"><Copy size={17} /> Duplizieren</button>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(formatTrainingPlanExport(selectedPlan));
                      showToast("Trainingsplan als Text kopiert.");
                    } catch {
                      showToast("Trainingsplan konnte nicht kopiert werden.", "error");
                    }
                  }}
                  type="button"
                ><Copy size={17} /> Als Text kopieren</button>
                {!selectedPlan.isTemplate && selectedPlan.id !== activePlanId ? <button onClick={() => activateMutation.mutate(selectedPlan.id)} type="button"><Check size={17} /> Aktivieren</button> : null}
                {!selectedPlan.isTemplate ? <button className="plan-menu-danger" onClick={() => openDeleteConfirm({ kind: "plan", id: selectedPlan.id, name: selectedPlan.name })} type="button"><Trash2 size={17} /> Löschen</button> : null}
              </div>
            </details>
          </div>
        ) : null}
      </section>

      {selectedPlan?.isTemplate ? (
        <section className="plan-template-callout">
          <div><strong>Vorlage ansehen</strong><p>Erstelle eine persönliche Kopie, um Tage und Übungen anzupassen.</p></div>
          <button disabled={createPlanMutation.isPending} onClick={() => createPlanMutation.mutate({ name: "Mein Trainingsplan", sourcePlanId: selectedPlan.id })} type="button">Als eigenen Plan verwenden</button>
        </section>
      ) : null}

      {!selectedPlan && !plansLoading ? <p className="plan-fallback-note">Gespeicherter Offline-Plan. Bearbeiten ist erst nach dem Laden deiner Pläne möglich.</p> : null}

      <div className="plan-day-list">
        {displayedDays.map((day, dayIndex) => (
          <article
            className={`plan-day-card ${draggedDayId === day.id ? "is-dragging" : ""}`}
            draggable={editable && Boolean(day.id)}
            key={day.id ?? `${day.weekday}-${day.title}`}
            onDragEnd={() => setDraggedDayId(null)}
            onDragOver={(event) => {
              if (editable && draggedDayId) event.preventDefault();
            }}
            onDragStart={(event: DragEvent<HTMLElement>) => {
              if (!day.id) return;
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", day.id);
              setDraggedDayId(day.id);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (draggedDayId && day.id) reorderDay(draggedDayId, day.id);
              setDraggedDayId(null);
            }}
          >
            <header className="plan-day-header">
              {editable ? <GripVertical aria-hidden="true" className="plan-grip" size={19} /> : null}
              <div className="plan-day-title"><span>{day.weekday ? weekdayLabel(day.weekday) : `Flexibel · Tag ${dayIndex + 1}`}</span><h2>{day.title}</h2><p>{day.focus}</p></div>
              {editable ? (
                <div className="plan-row-actions">
                  <button aria-label={`${day.title} nach oben`} disabled={dayIndex === 0 || reorderDaysMutation.isPending} onClick={() => moveDay(day, -1)} type="button"><ArrowUp size={17} /></button>
                  <button aria-label={`${day.title} nach unten`} disabled={dayIndex === displayedDays.length - 1 || reorderDaysMutation.isPending} onClick={() => moveDay(day, 1)} type="button"><ArrowDown size={17} /></button>
                  <button aria-label={`${day.title} bearbeiten`} onClick={() => setDayDialog({ day })} type="button"><Pencil size={17} /></button>
                  <button aria-label={`${day.title} löschen`} onClick={() => day.id && openDeleteConfirm({ kind: "day", id: day.id, name: day.title })} type="button"><Trash2 size={17} /></button>
                </div>
              ) : null}
            </header>

            <div className="plan-exercise-list">
              {day.exercises.map((exercise, exerciseIndex) => (
                <div
                  aria-label={`${exercise.name} bearbeiten`}
                  className={`plan-exercise-row ${draggedExercise?.exerciseId === exercise.id ? "is-dragging" : ""}`}
                  draggable={editable && Boolean(exercise.id)}
                  key={exercise.id ?? `${day.title}-${exercise.name}`}
                  onClick={() => editable && setExerciseDialog({ day, exercise })}
                  onDragEnd={() => setDraggedExercise(null)}
                  onDragOver={(event) => {
                    if (editable && draggedExercise?.dayId === day.id) event.preventDefault();
                  }}
                  onDragStart={(event) => {
                    event.stopPropagation();
                    if (!day.id || !exercise.id) return;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", exercise.id);
                    setDraggedExercise({ dayId: day.id, exerciseId: exercise.id });
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const dragged = draggedExercise;
                    if (dragged && dragged.dayId === day.id && exercise.id) reorderExercise(day, dragged.exerciseId, exercise.id);
                    setDraggedExercise(null);
                  }}
                  onKeyDown={(event) => editable && keyboardOpen(event, day, exercise)}
                  role={editable ? "button" : undefined}
                  tabIndex={editable ? 0 : undefined}
                >
                  {editable ? <GripVertical aria-hidden="true" className="plan-grip" size={18} /> : <Dumbbell aria-hidden="true" className="plan-exercise-icon" size={17} />}
                  <div className="plan-exercise-copy">
                    <strong>{exercise.name}</strong>
                    <span>{exercise.workingSets} Sätze · {exercise.repRange.min}–{exercise.repRange.max} Wdh.</span>
                    <small>{presetLabel(exercise)}</small>
                  </div>
                  {editable ? (
                    <div className="plan-row-actions plan-exercise-actions" onClick={(event) => event.stopPropagation()}>
                      <button aria-label={`${exercise.name} nach oben`} disabled={exerciseIndex === 0 || reorderExercisesMutation.isPending} onClick={() => moveExercise(day, exercise, -1)} type="button"><ArrowUp size={16} /></button>
                      <button aria-label={`${exercise.name} nach unten`} disabled={exerciseIndex === day.exercises.length - 1 || reorderExercisesMutation.isPending} onClick={() => moveExercise(day, exercise, 1)} type="button"><ArrowDown size={16} /></button>
                      <button aria-label={`${exercise.name} duplizieren`} disabled={duplicateExerciseMutation.isPending} onClick={() => exercise.id && duplicateExerciseMutation.mutate(exercise.id)} type="button"><Copy size={16} /></button>
                      <button aria-label={`${exercise.name} löschen`} onClick={() => exercise.id && openDeleteConfirm({ kind: "exercise", id: exercise.id, name: exercise.name })} type="button"><Trash2 size={16} /></button>
                    </div>
                  ) : null}
                </div>
              ))}
              {day.exercises.length === 0 ? <p className="plan-empty">Noch keine Übungen.</p> : null}
              {editable ? <button className="plan-add-row" onClick={() => setExerciseDialog({ day, exercise: null })} type="button"><Plus size={17} /> Übung hinzufügen</button> : null}
            </div>
          </article>
        ))}
      </div>

      {editable ? <button className="plan-add-day" onClick={() => setDayDialog({ day: null })} type="button"><Plus size={19} /> Trainingstag hinzufügen</button> : null}

      <PlanNameDialog
        initialName={planDialog === "rename" ? selectedPlan?.name ?? "" : "Mein Trainingsplan"}
        onClose={() => setPlanDialog(null)}
        onSubmit={(name) => {
          if (planDialog === "rename" && selectedPlan) renamePlanMutation.mutate({ id: selectedPlan.id, name });
          else createPlanMutation.mutate({ name });
        }}
        open={planDialog !== null}
        pending={createPlanMutation.isPending || renamePlanMutation.isPending}
        title={planDialog === "rename" ? "Plan umbenennen" : "Neuen Plan anlegen"}
      />
      <PlanImportDialog
        onClose={() => setImportDialogOpen(false)}
        onCopyPrompt={async () => {
          try {
            await navigator.clipboard.writeText(trainingPlanImportPrompt);
            showToast("Prompt kopiert.");
          } catch {
            showToast("Prompt konnte nicht kopiert werden.", "error");
          }
        }}
        onImport={(plan) => importPlanMutation.mutate(plan)}
        open={importDialogOpen}
        pending={importPlanMutation.isPending}
      />
      <DayDialog
        day={dayDialog?.day ?? null}
        usedWeekdays={new Set((selectedPlan?.days ?? []).filter((day) => day.id !== dayDialog?.day?.id).flatMap((day) => day.weekday ? [day.weekday] : []))}
        onClose={() => setDayDialog(null)}
        onSubmit={(draft) => selectedPlan && saveDayMutation.mutate({ planId: selectedPlan.id, dayId: dayDialog?.day?.id, draft })}
        open={dayDialog !== null}
        pending={saveDayMutation.isPending}
      />
      <ExerciseDialog
        day={exerciseDialog?.day ?? null}
        exercise={exerciseDialog?.exercise ?? null}
        onClose={() => setExerciseDialog(null)}
        onSubmit={(payload) => {
          const dayId = exerciseDialog?.day.id;
          if (dayId) saveExerciseMutation.mutate({ dayId, exerciseId: exerciseDialog?.exercise?.id, payload });
        }}
        open={exerciseDialog !== null}
        pending={saveExerciseMutation.isPending}
      />
      <ConfirmDialog
        confirmLabel="Löschen"
        description={confirmDescription}
        error={confirmError}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmCopy?.kind === "plan") deletePlanMutation.mutate(confirmCopy.id);
          if (confirmCopy?.kind === "day") deleteDayMutation.mutate(confirmCopy.id);
          if (confirmCopy?.kind === "exercise") deleteExerciseMutation.mutate(confirmCopy.id);
        }}
        open={confirmTarget !== null}
        pending={deletePlanMutation.isPending || deleteDayMutation.isPending || deleteExerciseMutation.isPending}
        pendingLabel="Wird gelöscht …"
        title={confirmCopy?.kind === "plan" ? "Plan löschen?" : confirmCopy?.kind === "day" ? "Trainingstag löschen?" : "Übung löschen?"}
      />
    </section>
  );
}
