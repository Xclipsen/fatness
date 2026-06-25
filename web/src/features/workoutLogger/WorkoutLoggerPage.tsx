import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ActiveWorkoutConflictError,
  createWorkoutLog,
  fetchActiveWorkout,
  fetchTrainingPlan,
  fetchWorkoutLogs,
  startActiveWorkout,
  updateActiveWorkout
} from "../../core/api/client";
import { nextTrainingDay, warmupRestTime } from "../../core/models/date";
import type { ActiveWorkout, ActiveWorkoutDraft, ActiveWorkoutRestTimer, Exercise, SetLogInput, TrainingDay, WorkoutLog, WorkoutLogInput } from "../../core/models/types";
import fallbackPlan from "../../data/training_plan.json";

type SetState = Record<string, SetLogInput>;

type WorkoutSummary = {
  durationMinutes: number | null;
  movedWeightKg: number;
  exerciseCount: number;
  setCount: number;
  repCount: number;
};

type EditingSet = {
  setKey: string;
  setType: "warmup" | "working";
  setNumber: number;
  label: string;
  rest: string;
  defaultReps: number | null;
  defaultValue: SetLogInput;
};

const WORKING_REST_SECONDS = 180;
const WARMUP_REST_SECONDS = 90;

function key(exerciseIndex: number, setType: string, setNumber: number) {
  return `${exerciseIndex}:${setType}:${setNumber}`;
}

function exerciseKey(exerciseIndex: number) {
  return `exercise:${exerciseIndex}`;
}

function setLabel(setType: "warmup" | "working", setNumber: number) {
  return setType === "warmup" ? `Aufwärmsatz ${setNumber}` : `Arbeitssatz ${setNumber}`;
}

function setRest(setType: "warmup" | "working") {
  return setType === "warmup" ? warmupRestTime() : "3 Min.";
}

function restSeconds(setType: "warmup" | "working") {
  return setType === "warmup" ? WARMUP_REST_SECONDS : WORKING_REST_SECONDS;
}

function defaultRepsForSet(setType: "warmup" | "working") {
  return setType === "warmup" ? 10 : 8;
}

function normalizeExerciseName(name: string) {
  return name.trim().toLocaleLowerCase("de-DE");
}

function hasPatchValue<T extends object>(patch: T, keyName: keyof T) {
  return Object.prototype.hasOwnProperty.call(patch, keyName);
}

function buildWorkoutSummary(input: WorkoutLogInput): WorkoutSummary {
  const allSets = input.exerciseLogs.flatMap((exerciseLog) => exerciseLog.sets);
  return {
    durationMinutes: input.durationMinutes,
    movedWeightKg: allSets.reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0),
    exerciseCount: input.exerciseLogs.length,
    setCount: allSets.length,
    repCount: allSets.reduce((total, set) => total + (set.reps ?? 0), 0)
  };
}

function minutesSince(startedAt: string | null, now = Date.now()) {
  if (!startedAt) return null;
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return null;
  return Math.max(1, Math.round((now - started) / 60000));
}

function formatElapsed(startedAt: string | null, now: number) {
  if (!startedAt) return "00:00";
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return "00:00";
  const seconds = Math.max(0, Math.floor((now - started) / 1000));
  return formatSeconds(seconds);
}

function formatSeconds(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const restSecondsValue = safeSeconds % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(restSecondsValue).padStart(2, "0")}`;
  return `${String(minutes).padStart(2, "0")}:${String(restSecondsValue).padStart(2, "0")}`;
}

function activeWorkoutToTrainingDay(activeWorkout: ActiveWorkout): TrainingDay {
  return {
    id: activeWorkout.trainingDay.id,
    weekday: activeWorkout.trainingDay.weekday,
    title: activeWorkout.trainingDay.title,
    focus: activeWorkout.trainingDay.focus,
    sortOrder: activeWorkout.trainingDay.sortOrder,
    exercises: activeWorkout.trainingDay.exercises.map((exercise) => ({
      id: exercise.id,
      name: exercise.name,
      warmup: {
        sets: exercise.warmupSets,
        reps: exercise.warmupReps,
        intensity: exercise.warmupIntensity
      },
      workingSets: exercise.workingSets,
      repRange: {
        min: exercise.repMin,
        max: exercise.repMax
      },
      category: exercise.category,
      sortOrder: exercise.sortOrder
    }))
  };
}

function parseDecimal(rawValue: string) {
  const normalized = rawValue.replace(",", ".");
  if (normalized === "") return null;
  const nextValue = Number(normalized);
  return Number.isFinite(nextValue) ? nextValue : null;
}

function allSetKeysForExercise(exercise: TrainingDay["exercises"][number], exerciseIndex: number) {
  return [
    ...Array.from({ length: exercise.warmup.sets }, (_, index) => key(exerciseIndex, "warmup", index + 1)),
    ...Array.from({ length: exercise.workingSets }, (_, index) => key(exerciseIndex, "working", index + 1))
  ];
}

function completedExerciseKeysFor(day: TrainingDay, completedSetKeys: string[]) {
  const completed = new Set(completedSetKeys);
  return day.exercises
    .map((exercise, exerciseIndex) => ({
      key: exerciseKey(exerciseIndex),
      complete: allSetKeysForExercise(exercise, exerciseIndex).every((setKey) => completed.has(setKey))
    }))
    .filter((entry) => entry.complete)
    .map((entry) => entry.key);
}

function findLastLoggedSet(logs: WorkoutLog[], exercise: Exercise, setType: "warmup" | "working", setNumber: number) {
  const exerciseName = normalizeExerciseName(exercise.name);

  for (const log of logs) {
    const matchingExerciseLog = log.exerciseLogs.find((exerciseLog) => {
      const loggedExerciseName = exerciseLog.exercise?.name ?? exerciseLog.substitutionName;
      return (
        (exercise.id && exerciseLog.exercise?.id === exercise.id) ||
        (loggedExerciseName ? normalizeExerciseName(loggedExerciseName) === exerciseName : false)
      );
    });

    const matchingSet = matchingExerciseLog?.sets.find((set) => set.setType === setType && set.setNumber === setNumber);
    if (matchingSet) return matchingSet;
  }

  return null;
}

function SwipeNumberInput({
  label,
  value,
  placeholder,
  step,
  onChange
}: {
  label: string;
  value: number | null;
  placeholder: string;
  step: number;
  onChange: (value: number | null) => void;
}) {
  const startY = useRef<number | null>(null);
  const remainder = useRef(0);

  function move(direction: 1 | -1) {
    onChange(Math.max(0, Number(((value ?? 0) + direction * step).toFixed(2))));
  }

  function onPointerDown(event: PointerEvent<HTMLInputElement>) {
    startY.current = event.clientY;
    remainder.current = 0;
  }

  function onPointerMove(event: PointerEvent<HTMLInputElement>) {
    if (startY.current === null) return;
    const delta = startY.current - event.clientY;
    const total = remainder.current + delta;
    const steps = Math.trunc(total / 28);
    if (steps !== 0) {
      onChange(Math.max(0, Number(((value ?? 0) + steps * step).toFixed(2))));
      remainder.current = total - steps * 28;
      startY.current = event.clientY;
    }
  }

  function onPointerUp() {
    startY.current = null;
    remainder.current = 0;
  }

  return (
    <div className="wheel-input">
      <span>{label}</span>
      <input
        enterKeyHint="done"
        inputMode="decimal"
        placeholder={placeholder}
        type="text"
        value={value ?? ""}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(event) => {
          event.preventDefault();
          move(event.deltaY < 0 ? 1 : -1);
        }}
        onChange={(event) => onChange(parseDecimal(event.target.value))}
      />
      <small>hoch/runter ziehen</small>
    </div>
  );
}

function SetParameterModal({
  editingSet,
  setValue,
  onUpdate,
  onClose
}: {
  editingSet: EditingSet;
  setValue: SetLogInput | undefined;
  onUpdate: (patch: Partial<SetLogInput>) => void;
  onClose: () => void;
}) {
  const reps = setValue ? setValue.reps : editingSet.defaultReps;
  const weight = setValue ? setValue.weightKg : null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="parameter-sheet">
        <div className="sheet-header">
          <div>
            <p className="eyebrow">Parameter bearbeiten</p>
            <h2>{editingSet.label}</h2>
          </div>
          <button type="button" onClick={onClose}>×</button>
        </div>
        <div className="sheet-meta">
          <span>Pause: {editingSet.rest}</span>
          <span>Aktuell: {reps ?? "-"} Wdh. | {weight ?? "-"} kg</span>
        </div>
        <div className="wheel-panel">
          <SwipeNumberInput label="Wiederholungen" placeholder="Wdh." step={1} value={reps} onChange={(value) => onUpdate({ reps: value })} />
          <SwipeNumberInput label="Gewicht [kg]" placeholder="kg" step={1} value={weight} onChange={(value) => onUpdate({ weightKg: value })} />
        </div>
        <button className="sheet-save" type="button" onClick={onClose}>Parameter speichern</button>
      </div>
    </div>
  );
}

export default function WorkoutLoggerPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [selectedWeekday, setSelectedWeekday] = useState<TrainingDay["weekday"]>("monday");
  const [sets, setSets] = useState<SetState>({});
  const [completedSetKeys, setCompletedSetKeys] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState<WorkoutSummary | null>(null);
  const [openExerciseIndex, setOpenExerciseIndex] = useState<number | null>(null);
  const [editingSet, setEditingSet] = useState<EditingSet | null>(null);
  const [restTimer, setRestTimer] = useState<ActiveWorkoutRestTimer | null>(null);
  const [now, setNow] = useState(Date.now());
  const hydratedActiveWorkoutId = useRef<string | null>(null);
  const [hydratedWorkoutId, setHydratedWorkoutId] = useState<string | null>(null);
  const finishHandled = useRef(false);
  const skipNextDraftSave = useRef(false);

  const { data = fallbackPlan as TrainingDay[] } = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const { data: workoutLogs = [] } = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });
  const { data: activeWorkoutResult } = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });

  const nextDay = nextTrainingDay(data, workoutLogs.length);
  const activeWorkout = activeWorkoutResult?.activeWorkout ?? null;
  const activeTrainingDay = activeWorkout ? activeWorkoutToTrainingDay(activeWorkout) : null;
  const selectedDay = activeTrainingDay ?? data.find((day) => day.weekday === selectedWeekday) ?? nextDay ?? data[0];
  const startedAt = activeWorkout?.startedAt ?? null;
  const elapsedLabel = formatElapsed(startedAt, now);
  const trackedDurationMinutes = minutesSince(startedAt, now);
  const online = navigator.onLine;
  const completedSetKeySet = useMemo(() => new Set(completedSetKeys), [completedSetKeys]);
  const derivedCompletedExerciseKeys = useMemo(() => completedExerciseKeysFor(selectedDay, completedSetKeys), [selectedDay, completedSetKeys]);
  const restRemainingSeconds = restTimer ? Math.ceil((new Date(restTimer.endsAt).getTime() - now) / 1000) : 0;

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (activeWorkout && hydratedActiveWorkoutId.current !== activeWorkout.id) {
      hydratedActiveWorkoutId.current = activeWorkout.id;
      skipNextDraftSave.current = true;
      setSets(activeWorkout.draft?.sets ?? {});
      setCompletedSetKeys(activeWorkout.draft?.completedSetKeys ?? []);
      setNotes(activeWorkout.notes ?? "");
      setRestTimer(activeWorkout.restTimer);
      setSummary(null);
      setMessage("");
      setHydratedWorkoutId(activeWorkout.id);
      return;
    }
    if (!activeWorkout && hydratedActiveWorkoutId.current !== null) {
      hydratedActiveWorkoutId.current = null;
      setHydratedWorkoutId(null);
      setSets({});
      setCompletedSetKeys([]);
      setNotes("");
      setRestTimer(null);
      setOpenExerciseIndex(null);
      finishHandled.current = false;
    }
  }, [activeWorkout]);

  useEffect(() => {
    if (activeTrainingDay) {
      setSelectedWeekday(activeTrainingDay.weekday);
      return;
    }
    const requestedDay = searchParams.get("day") as TrainingDay["weekday"] | null;
    const matchingRequestedDay = data.find((day) => day.weekday === requestedDay);
    if (matchingRequestedDay) {
      setSelectedWeekday(matchingRequestedDay.weekday);
      return;
    }
    if (nextDay) setSelectedWeekday(nextDay.weekday);
  }, [activeTrainingDay, data, nextDay?.weekday, searchParams]);

  const { mutate: saveActiveWorkoutDraft } = useMutation({ mutationFn: updateActiveWorkout });

  useEffect(() => {
    if (!activeWorkout || hydratedActiveWorkoutId.current !== activeWorkout.id) return;
    if (skipNextDraftSave.current) {
      skipNextDraftSave.current = false;
      return;
    }
    const draft: ActiveWorkoutDraft = {
      sets,
      completedSetKeys,
      completedExerciseKeys: derivedCompletedExerciseKeys
    };
    const timeout = window.setTimeout(() => {
      saveActiveWorkoutDraft({ notes: notes || null, draft, restTimer });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [activeWorkout, completedSetKeys, derivedCompletedExerciseKeys, notes, restTimer, saveActiveWorkoutDraft, sets]);

  useEffect(() => {
    if (restTimer?.status === "running" && restRemainingSeconds <= 0) {
      setRestTimer({ ...restTimer, status: "finished" });
    }
  }, [restRemainingSeconds, restTimer]);

  const startMutation = useMutation({
    mutationFn: startActiveWorkout,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
      setMessage("");
    },
    onError: async (error) => {
      if (error instanceof ActiveWorkoutConflictError) {
        await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
        setMessage("Es läuft bereits ein Training. Du bist wieder beim aktiven Training.");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Training konnte nicht gestartet werden");
    }
  });

  const finishMutation = useMutation({
    mutationFn: createWorkoutLog,
    onSuccess: async (_result, variables) => {
      setSummary(buildWorkoutSummary(variables));
      setMessage("Training gespeichert.");
      setSets({});
      setCompletedSetKeys([]);
      setNotes("");
      setOpenExerciseIndex(null);
      setRestTimer(null);
      hydratedActiveWorkoutId.current = null;
      await queryClient.invalidateQueries({ queryKey: ["workoutLogs"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Training konnte nicht gespeichert werden")
  });

  function startSelectedTraining(trainingDay: TrainingDay) {
    setMessage("");
    if (!trainingDay.id) {
      setMessage("Verbinde dich einmal mit der API, bevor du ein Training startest.");
      return;
    }
    if (!online) {
      setMessage("Du bist offline. Training starten braucht in v1 Internet.");
      return;
    }
    startMutation.mutate(trainingDay.id);
  }

  function defaultSet(exercise: Exercise, setType: "warmup" | "working", setNumber: number): SetLogInput {
    const lastSet = findLastLoggedSet(workoutLogs, exercise, setType, setNumber);
    return {
      setType,
      setNumber,
      weightKg: lastSet?.weightKg ?? null,
      reps: lastSet?.reps ?? defaultRepsForSet(setType),
      rir: null
    };
  }

  function updateSet(setKey: string, patch: Partial<SetLogInput>) {
    setSets((current) => {
      const existing = current[setKey];
      return {
        ...current,
        [setKey]: {
          setType: hasPatchValue(patch, "setType") ? patch.setType! : existing?.setType ?? "working",
          setNumber: hasPatchValue(patch, "setNumber") ? patch.setNumber! : existing?.setNumber ?? 1,
          weightKg: hasPatchValue(patch, "weightKg") ? patch.weightKg ?? null : existing?.weightKg ?? null,
          reps: hasPatchValue(patch, "reps") ? patch.reps ?? null : existing?.reps ?? null,
          rir: hasPatchValue(patch, "rir") ? patch.rir ?? null : existing?.rir ?? null
        }
      };
    });
  }

  function startRestTimer(setKey: string, label: string, setType: "warmup" | "working") {
    const startedAtValue = new Date();
    const durationSeconds = restSeconds(setType);
    setRestTimer({
      setKey,
      label,
      durationSeconds,
      startedAt: startedAtValue.toISOString(),
      endsAt: new Date(startedAtValue.getTime() + durationSeconds * 1000).toISOString(),
      status: "running"
    });
  }

  function toggleSet(exercise: Exercise, setKey: string, setType: "warmup" | "working", setNumber: number) {
    setCompletedSetKeys((current) => {
      const isComplete = current.includes(setKey);
      if (isComplete) {
        if (restTimer?.setKey === setKey) setRestTimer(null);
        return current.filter((item) => item !== setKey);
      }
      setSets((existing) => ({
        ...existing,
        [setKey]: existing[setKey] ?? defaultSet(exercise, setType, setNumber)
      }));
      startRestTimer(setKey, setLabel(setType, setNumber), setType);
      return [...current, setKey];
    });
  }

  function toggleExercise(exercise: TrainingDay["exercises"][number], exerciseIndex: number) {
    const setKeys = allSetKeysForExercise(exercise, exerciseIndex);
    const allComplete = setKeys.every((setKey) => completedSetKeySet.has(setKey));
    setCompletedSetKeys((current) => {
      if (allComplete) return current.filter((setKey) => !setKeys.includes(setKey));
      const next = new Set(current);
      setKeys.forEach((setKey) => next.add(setKey));
      return Array.from(next);
    });
    setSets((current) => {
      const next = { ...current };
      Array.from({ length: exercise.warmup.sets }, (_, index) => {
        const setNumber = index + 1;
        const setKey = key(exerciseIndex, "warmup", setNumber);
        next[setKey] = next[setKey] ?? defaultSet(exercise, "warmup", setNumber);
      });
      Array.from({ length: exercise.workingSets }, (_, index) => {
        const setNumber = index + 1;
        const setKey = key(exerciseIndex, "working", setNumber);
        next[setKey] = next[setKey] ?? defaultSet(exercise, "working", setNumber);
      });
      return next;
    });
    if (allComplete && restTimer && setKeys.includes(restTimer.setKey)) {
      setRestTimer(null);
    }
    if (!allComplete && setKeys.length > 0) {
      const lastWorkingSetNumber = exercise.workingSets;
      const timerSetType = lastWorkingSetNumber > 0 ? "working" : "warmup";
      const timerSetNumber = lastWorkingSetNumber > 0 ? lastWorkingSetNumber : exercise.warmup.sets;
      startRestTimer(key(exerciseIndex, timerSetType, timerSetNumber), `${exercise.name} fertig`, timerSetType);
    }
  }

  function buildWorkoutInput(): WorkoutLogInput | null {
    setMessage("");
    setSummary(null);
    if (!activeWorkout || !selectedDay.id) {
      setMessage("Starte zuerst ein Training.");
      return null;
    }
    if (!online) {
      setMessage("Du bist offline. Training speichern braucht in v1 Internet.");
      return null;
    }
    return {
      workoutDayId: selectedDay.id,
      performedAt: new Date().toISOString(),
      durationMinutes: trackedDurationMinutes,
      notes: notes || null,
      exerciseLogs: selectedDay.exercises.flatMap((exercise, exerciseIndex) => {
        const loggedSets = [
          ...Array.from({ length: exercise.warmup.sets }, (_, index) => {
            const setNumber = index + 1;
            const setKey = key(exerciseIndex, "warmup", setNumber);
            return completedSetKeySet.has(setKey) ? sets[setKey] ?? defaultSet(exercise, "warmup", setNumber) : null;
          }),
          ...Array.from({ length: exercise.workingSets }, (_, index) => {
            const setNumber = index + 1;
            const setKey = key(exerciseIndex, "working", setNumber);
            return completedSetKeySet.has(setKey) ? sets[setKey] ?? defaultSet(exercise, "working", setNumber) : null;
          })
        ].filter((set): set is SetLogInput => Boolean(set));

        if (loggedSets.length === 0) return [];
        return [{
          exerciseId: exercise.id ?? null,
          substitutionName: null,
          notes: null,
          sets: loggedSets
        }];
      })
    };
  }

  function finishTraining() {
    const input = buildWorkoutInput();
    if (input) finishMutation.mutate(input);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    finishTraining();
  }

  useEffect(() => {
    if (searchParams.get("finish") !== "1" || finishHandled.current || !activeWorkout || hydratedWorkoutId !== activeWorkout.id) return;
    finishHandled.current = true;
    finishTraining();
  }, [activeWorkout, hydratedWorkoutId, searchParams]);

  if (summary) {
    return (
      <section className="page">
        <section className="finish-page">
          <p className="eyebrow">Training beendet</p>
          <h1>Zusammenfassung</h1>
          <div className="summary-grid">
            <div>
              <span>Trainingsdauer</span>
              <strong>{summary.durationMinutes ? `${summary.durationMinutes} Min.` : "Nicht gesetzt"}</strong>
            </div>
            <div>
              <span>Bewegtes Gewicht</span>
              <strong>{summary.movedWeightKg.toLocaleString("de-DE")} kg</strong>
            </div>
            <div>
              <span>Übungen</span>
              <strong>{summary.exerciseCount}</strong>
            </div>
            <div>
              <span>Sätze</span>
              <strong>{summary.setCount}</strong>
            </div>
            <div>
              <span>Wiederholungen</span>
              <strong>{summary.repCount}</strong>
            </div>
          </div>
          <Link className="primary-link finish-link" to="/today">Zum Trainingsplan</Link>
        </section>
      </section>
    );
  }

  if (!activeWorkout) {
    return (
      <section className="page">
        <p className="eyebrow">Training loggen</p>
        <h1>Training starten</h1>
        <p className="muted">Wähle eine Einheit aus. Die Satzfelder erscheinen erst, wenn das Training wirklich gestartet ist.</p>
        {!online ? <p className="error">Offline: Starten ist deaktiviert.</p> : null}
        <article className="start-panel">
          <div>
            <p className="eyebrow">Nächste Einheit</p>
            <h2>{nextDay?.title ?? selectedDay.title}</h2>
            <p>{nextDay?.focus ?? selectedDay.focus}</p>
          </div>
          <button className="primary-link" disabled={!online || startMutation.isPending || !nextDay} onClick={() => nextDay && startSelectedTraining(nextDay)}>
            {startMutation.isPending ? "Startet..." : "Nächstes starten"}
          </button>
        </article>
        <div className="logger-form">
          <label>
            Andere Einheit
            <select value={selectedWeekday} onChange={(event) => setSelectedWeekday(event.target.value as TrainingDay["weekday"])}>
              {data.map((day) => (
                <option key={day.weekday} value={day.weekday}>
                  Nr. {day.sortOrder}: {day.title} - {day.focus}
                </option>
              ))}
            </select>
          </label>
          <button className="secondary-button" disabled={!online || startMutation.isPending} onClick={() => startSelectedTraining(selectedDay)}>
            Ausgewähltes Training starten
          </button>
          {message ? <p className="error">{message}</p> : null}
        </div>
      </section>
    );
  }

  return (
    <section className="page">
      <p className="eyebrow">Gestartetes Training</p>
      <h1>{selectedDay.title}</h1>
      <p className="muted">{selectedDay.focus}</p>
      {!online ? <p className="error">Offline: Speichern ist deaktiviert.</p> : null}
      {restTimer && restTimer.status !== "dismissed" ? (
        <div className={`rest-timer ${restTimer.status}`}>
          <div>
            <span>{restTimer.status === "finished" ? "Pause fertig" : "Pause läuft"}</span>
            <strong>{restTimer.label}</strong>
          </div>
          <b>{restTimer.status === "finished" ? "00:00" : formatSeconds(restRemainingSeconds)}</b>
          <div className="timer-actions">
            {restTimer.status === "running" ? (
              <>
                <button type="button" onClick={() => setRestTimer({ ...restTimer, status: "finished" })}>Beenden</button>
                <button type="button" onClick={() => setRestTimer({ ...restTimer, endsAt: new Date(new Date(restTimer.endsAt).getTime() + 30000).toISOString() })}>+30s</button>
              </>
            ) : (
              <button type="button" onClick={() => setRestTimer(null)}>Ausblenden</button>
            )}
          </div>
        </div>
      ) : null}
      <form onSubmit={submit} className="logger-form">
        <div className="locked-training">
          <span>Gestartetes Training</span>
          <strong>
            Nr. {selectedDay.sortOrder}: {selectedDay.title} - {selectedDay.focus}
          </strong>
        </div>
        <div className="field-grid">
          <div className="duration-display">
            <span>Dauer</span>
            <strong>{elapsedLabel}</strong>
          </div>
          <label>
            Notizen
            <input placeholder="optional" value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
        </div>
        {selectedDay.exercises.map((exercise, exerciseIndex) => {
          const exerciseSetKeys = allSetKeysForExercise(exercise, exerciseIndex);
          const exerciseComplete = exerciseSetKeys.every((setKey) => completedSetKeySet.has(setKey));
          const isOpen = openExerciseIndex === exerciseIndex;
          return (
            <article className="workout-exercise" key={exercise.name}>
              <div className="exercise-heading-row">
                <button
                  aria-pressed={exerciseComplete}
                  className={`check-button ${exerciseComplete ? "checked" : ""}`}
                  type="button"
                  onClick={() => toggleExercise(exercise, exerciseIndex)}
                >
                  ✓
                </button>
                <button
                  className="exercise-heading exercise-toggle"
                  type="button"
                  onClick={() => setOpenExerciseIndex((current) => (current === exerciseIndex ? null : exerciseIndex))}
                >
                  <div>
                    <h2>{exercise.name}</h2>
                    <p>{exercise.workingSets} Arbeitssätze im Bereich {exercise.repRange.min}-{exercise.repRange.max} Wdh.</p>
                  </div>
                  <span>{exerciseIndex + 1}</span>
                </button>
              </div>
              <div className={`exercise-body ${isOpen ? "open" : ""}`}>
                <div className="exercise-body-inner">
                  <div className="set-grid header">
                    <span>Satz</span>
                    <span>Wdh.</span>
                    <span>Kg</span>
                  </div>
                  {[...Array.from({ length: exercise.warmup.sets }, (_, index) => ["warmup", index + 1] as const),
                    ...Array.from({ length: exercise.workingSets }, (_, index) => ["working", index + 1] as const)].map(
                    ([setType, setNumber]) => {
                      const setKey = key(exerciseIndex, setType, setNumber);
                      const currentSet = sets[setKey] ?? defaultSet(exercise, setType, setNumber);
                      const setComplete = completedSetKeySet.has(setKey);
                      return (
                        <div className={`set-grid ${setComplete ? "set-complete" : ""}`} key={setKey}>
                          <span className="set-label-cell">
                            <button
                              aria-pressed={setComplete}
                              className={`check-button small ${setComplete ? "checked" : ""}`}
                              type="button"
                              onClick={() => toggleSet(exercise, setKey, setType, setNumber)}
                            >
                              ✓
                            </button>
                            <span>
                              <strong>{setLabel(setType, setNumber)}</strong>
                              <small>Pause {setRest(setType)}</small>
                            </span>
                          </span>
                          <button
                            className="set-value-button"
                            type="button"
                            onClick={() =>
                              setEditingSet({
                                setKey,
                                setType,
                                setNumber,
                                label: setLabel(setType, setNumber),
                                rest: setRest(setType),
                                defaultReps: defaultRepsForSet(setType),
                                defaultValue: currentSet
                              })
                            }
                          >
                            {currentSet.reps ?? "-"}
                          </button>
                          <button
                            className="set-value-button"
                            type="button"
                            onClick={() =>
                              setEditingSet({
                                setKey,
                                setType,
                                setNumber,
                                label: setLabel(setType, setNumber),
                                rest: setRest(setType),
                                defaultReps: defaultRepsForSet(setType),
                                defaultValue: currentSet
                              })
                            }
                          >
                            {currentSet.weightKg ?? "-"} kg
                          </button>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>
            </article>
          );
        })}
        {message ? <p className={message.includes("gespeichert") ? "success" : "error"}>{message}</p> : null}
        <button className="sticky-submit" disabled={!online || finishMutation.isPending}>
          {finishMutation.isPending ? "Speichert..." : "Training beenden"}
        </button>
      </form>
      {editingSet ? (
        <SetParameterModal
          editingSet={editingSet}
          setValue={sets[editingSet.setKey] ?? editingSet.defaultValue}
          onUpdate={(patch) =>
            updateSet(editingSet.setKey, {
              ...editingSet.defaultValue,
              setType: editingSet.setType,
              setNumber: editingSet.setNumber,
              ...patch
            })
          }
          onClose={() => setEditingSet(null)}
        />
      ) : null}
    </section>
  );
}
