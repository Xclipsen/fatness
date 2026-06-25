import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { addExercise, deleteExercise, fetchTrainingPlan, updateExercise, type ExercisePayload } from "../../core/api/client";
import type { Exercise, TrainingDay } from "../../core/models/types";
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
  const { data = fallbackPlan as TrainingDay[] } = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });

  return (
    <section className="page">
      <p className="eyebrow">6er-PPL-Folge</p>
      <h1>Trainingsplan</h1>
      <div className="day-list">
        {data.map((day) => (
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
                {day.exercises.map((exercise) => (
                  <ExerciseEditor exercise={exercise} key={exercise.id ?? `${day.weekday}-${exercise.name}`} />
                ))}
                <AddExerciseForm day={day} />
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
