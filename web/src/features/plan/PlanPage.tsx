import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  activateTrainingPlan,
  addExercise,
  createTrainingPlan,
  deleteExercise,
  deleteTrainingPlan,
  fetchGyms,
  fetchTrainingPlan,
  fetchTrainingPlans,
  updateExercise,
  type ExercisePayload
} from "../../core/api/client";
import type { Exercise, TrainingDay, TrainingPlan } from "../../core/models/types";
import fallbackPlan from "../../data/training_plan.json";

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

const emptyExercise: ExercisePayload = {
  name: "",
  warmupSets: 1,
  warmupReps: 10,
  workingSets: 3,
  repMin: 8,
  repMax: 12
};

function NumberField({
  label,
  value,
  onChange
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      {label}
      <input inputMode="numeric" value={value} onChange={(event) => onChange(Number(event.target.value) || 0)} />
    </label>
  );
}

function ExerciseEditor({ exercise }: { exercise: Exercise }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => payloadFromExercise(exercise));
  const [message, setMessage] = useState("");

  const saveMutation = useMutation({
    mutationFn: () => updateExercise(exercise.id!, draft),
    onSuccess: async () => {
      setMessage("Gespeichert.");
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Konnte nicht speichern")
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteExercise(exercise.id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Konnte nicht löschen")
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    saveMutation.mutate();
  }

  return (
    <form className="exercise-editor" onSubmit={submit}>
      <label className="wide-field">
        Übung
        <input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
      </label>
      <div className="editor-grid">
        <NumberField label="Aufwärmsätze" value={draft.warmupSets} onChange={(value) => setDraft((current) => ({ ...current, warmupSets: value }))} />
        <NumberField label="Aufwärm-Wdh." value={draft.warmupReps} onChange={(value) => setDraft((current) => ({ ...current, warmupReps: value }))} />
        <NumberField label="Arbeitssätze" value={draft.workingSets} onChange={(value) => setDraft((current) => ({ ...current, workingSets: value }))} />
        <NumberField label="Min. Wdh." value={draft.repMin} onChange={(value) => setDraft((current) => ({ ...current, repMin: value }))} />
        <NumberField label="Max. Wdh." value={draft.repMax} onChange={(value) => setDraft((current) => ({ ...current, repMax: value }))} />
      </div>
      {message ? <p className={message.includes("Gespeichert") ? "success" : "error"}>{message}</p> : null}
      <div className="editor-actions">
        <button disabled={saveMutation.isPending}>Speichern</button>
        <button className="secondary-button" disabled={deleteMutation.isPending} type="button" onClick={() => deleteMutation.mutate()}>
          Löschen
        </button>
      </div>
    </form>
  );
}

function AddExerciseForm({ day }: { day: TrainingDay }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(emptyExercise);
  const [message, setMessage] = useState("");

  const mutation = useMutation({
    mutationFn: () => addExercise(day.id!, draft),
    onSuccess: async () => {
      setDraft(emptyExercise);
      setMessage("Übung hinzugefügt.");
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Konnte Übung nicht hinzufügen")
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    mutation.mutate();
  }

  return (
    <form className="exercise-editor add-exercise" onSubmit={submit}>
      <label className="wide-field">
        Neue Übung
        <input placeholder="Name" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
      </label>
      <div className="editor-grid">
        <NumberField label="Aufwärmsätze" value={draft.warmupSets} onChange={(value) => setDraft((current) => ({ ...current, warmupSets: value }))} />
        <NumberField label="Aufwärm-Wdh." value={draft.warmupReps} onChange={(value) => setDraft((current) => ({ ...current, warmupReps: value }))} />
        <NumberField label="Arbeitssätze" value={draft.workingSets} onChange={(value) => setDraft((current) => ({ ...current, workingSets: value }))} />
        <NumberField label="Min. Wdh." value={draft.repMin} onChange={(value) => setDraft((current) => ({ ...current, repMin: value }))} />
        <NumberField label="Max. Wdh." value={draft.repMax} onChange={(value) => setDraft((current) => ({ ...current, repMax: value }))} />
      </div>
      {message ? <p className={message.includes("hinzugefügt") ? "success" : "error"}>{message}</p> : null}
      <button disabled={mutation.isPending}>Übung hinzufügen</button>
    </form>
  );
}

export default function PlanPage() {
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [newPlanName, setNewPlanName] = useState("Mein Trainingsplan");
  const [message, setMessage] = useState("");
  const { data = fallbackPlan as TrainingDay[] } = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const { data: plansResult } = useQuery({ queryKey: ["trainingPlans"], queryFn: fetchTrainingPlans });
  const { data: gymsResult } = useQuery({ queryKey: ["gyms"], queryFn: fetchGyms });
  const queryClient = useQueryClient();
  const plans = plansResult?.plans ?? [];
  const activeGym = gymsResult?.gyms.find((gym) => gym.id === gymsResult.activeGymId) ?? null;
  const activePlanId = plansResult?.activeTrainingPlanId ?? null;
  const templatePlan = plans.find((plan) => plan.isTemplate) ?? null;
  const selectedPlan = useMemo<TrainingPlan | null>(
    () => plans.find((plan) => plan.id === selectedPlanId) ?? plans.find((plan) => plan.id === activePlanId) ?? null,
    [activePlanId, plans, selectedPlanId]
  );
  const displayedDays = selectedPlan?.days ?? data;
  const editable = Boolean(selectedPlan && !selectedPlan.isTemplate);

  useEffect(() => {
    if (!selectedPlanId && activePlanId) setSelectedPlanId(activePlanId);
  }, [activePlanId, selectedPlanId]);

  const invalidatePlans = async () => {
    await queryClient.invalidateQueries({ queryKey: ["trainingPlans"] });
    await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
    await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
  };

  const createMutation = useMutation({
    mutationFn: () => createTrainingPlan({ name: newPlanName, sourcePlanId: templatePlan?.id }),
    onSuccess: async (result) => {
      setMessage("Plan erstellt.");
      setSelectedPlanId(result.plan.id);
      await invalidatePlans();
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Plan konnte nicht erstellt werden")
  });

  const copyMutation = useMutation({
    mutationFn: (sourcePlanId: string) => createTrainingPlan({ name: `${newPlanName || "Kopie"} Kopie`, sourcePlanId }),
    onSuccess: async (result) => {
      setMessage("Plan kopiert.");
      setSelectedPlanId(result.plan.id);
      await invalidatePlans();
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Plan konnte nicht kopiert werden")
  });

  const activateMutation = useMutation({
    mutationFn: activateTrainingPlan,
    onSuccess: async () => {
      setMessage("Aktiver Plan geändert.");
      await invalidatePlans();
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Plan konnte nicht aktiviert werden")
  });

  const deleteMutation = useMutation({
    mutationFn: deleteTrainingPlan,
    onSuccess: async () => {
      setMessage("Plan gelöscht.");
      setSelectedPlanId(null);
      await invalidatePlans();
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Plan konnte nicht gelöscht werden")
  });

  function submitNewPlan(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    createMutation.mutate();
  }

  return (
    <section className="page">
      <p className="eyebrow">Pläne verwalten</p>
      <h1>Trainingsplan</h1>
      {activeGym ? <p className="studio-meta">Startwerte fuer Studio: {activeGym.name}</p> : null}
      <section className="plan-manager">
        <form className="plan-create-row" onSubmit={submitNewPlan}>
          <label>
            Neuer Plan
            <input value={newPlanName} onChange={(event) => setNewPlanName(event.target.value)} />
          </label>
          <button disabled={createMutation.isPending || !newPlanName.trim()}>Anlegen</button>
        </form>
        <label>
          Plan auswählen
          <select value={selectedPlan?.id ?? ""} onChange={(event) => setSelectedPlanId(event.target.value)}>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.isTemplate ? "Standard: " : ""}{plan.name}{plan.id === activePlanId ? " (aktiv)" : ""}
              </option>
            ))}
          </select>
        </label>
        {selectedPlan ? (
          <div className="plan-actions">
            <button
              className="secondary-button"
              disabled={selectedPlan.isTemplate || selectedPlan.id === activePlanId || activateMutation.isPending}
              type="button"
              onClick={() => activateMutation.mutate(selectedPlan.id)}
            >
              Aktiv setzen
            </button>
            <button className="secondary-button" disabled={copyMutation.isPending} type="button" onClick={() => copyMutation.mutate(selectedPlan.id)}>
              Kopieren
            </button>
            <button
              className="danger inline-danger"
              disabled={selectedPlan.isTemplate || deleteMutation.isPending}
              type="button"
              onClick={() => {
                if (window.confirm("Diesen Trainingsplan löschen?")) deleteMutation.mutate(selectedPlan.id);
              }}
            >
              Plan löschen
            </button>
          </div>
        ) : null}
        {message ? <p className={message.includes("konnte") ? "error" : "success"}>{message}</p> : null}
        {selectedPlan?.isTemplate ? <p className="notice">Der Standardplan bleibt immer verfügbar. Kopiere ihn, um ihn zu bearbeiten.</p> : null}
      </section>
      <div className="day-list">
        {displayedDays.map((day) => (
          <article className="day-panel" key={day.weekday}>
            <button className="day-toggle" type="button" onClick={() => setOpenDay(openDay === day.weekday ? null : day.weekday)}>
              <div>
                <h2>{day.title}</h2>
                <p>{day.focus}</p>
              </div>
              <span>Nr. {day.sortOrder}</span>
            </button>
            {openDay === day.weekday ? (
              <div className="editable-exercises">
                {day.exercises.map((exercise) =>
                  editable ? (
                    <ExerciseEditor exercise={exercise} key={exercise.id ?? `${day.weekday}-${exercise.name}`} />
                  ) : (
                    <div className="exercise-card" key={exercise.id ?? `${day.weekday}-${exercise.name}`}>
                      <div>
                        <strong>{exercise.name}</strong>
                        <p>{exercise.workingSets} Arbeitssätze im Bereich {exercise.repRange.min}-{exercise.repRange.max} Wdh.</p>
                      </div>
                      <span>{exercise.category}</span>
                    </div>
                  )
                )}
                {editable ? <AddExerciseForm day={day} /> : null}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
