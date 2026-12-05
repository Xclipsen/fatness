import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  GripVertical,
  MoreVertical,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  Trophy
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ActiveWorkoutConflictError,
  StaleWorkoutDraftError,
  cancelRestNotification,
  createWorkoutLog,
  deleteActiveWorkout,
  fetchActiveWorkout,
  fetchTrainingDayProgression,
  fetchTrainingPlan,
  fetchTrainingSchedule,
  fetchWorkoutLogs,
  scheduleRestNotification,
  startActiveWorkout,
  updateActiveWorkout,
  updateExercise
} from "../../core/api/client";
import { currentWeekStart, localDateKey, weekdayLabel } from "../../core/models/date";
import type {
  ActiveWorkout,
  ActiveWorkoutDraft,
  ActiveWorkoutRestTimer,
  SessionExercise,
  SessionSet,
  SetLogInput,
  SetType,
  TrainingDay,
  TrainingScheduleSlot,
  WorkoutLog,
  WorkoutLogInput
} from "../../core/models/types";
import { enableRestNotifications, hasRestNotificationSubscription, supportsPushNotifications } from "../../core/push/restNotifications";
import { ConfirmDialog, Dialog } from "../../core/ui/Dialog";
import { useToast } from "../../core/ui/Toast";
import fallbackPlan from "../../data/training_plan.json";
import "./workoutLogger.css";

type ActiveWorkoutQueryData = { activeWorkout: ActiveWorkout | null };
type SaveStatus = "saved" | "saving" | "error";
type ConfirmAction = "finish" | "discard" | null;
type WorkoutSummary = {
  durationMinutes: number | null;
  movedWeightKg: number;
  exerciseCount: number;
  setCount: number;
  repCount: number;
};
type StartChoice = { day: TrainingDay; slot: TrainingScheduleSlot | null };

const WORKING_REST_SECONDS = 180;
const WARMUP_REST_SECONDS = 90;
const INACTIVITY_TIMEOUT_MINUTES = 15;
const INACTIVITY_TIMEOUT_MS = INACTIVITY_TIMEOUT_MINUTES * 60 * 1000;
const SET_TYPE_LABELS: Record<SetType, string> = {
  warmup: "Aufwärmen",
  working: "Arbeitssatz",
  drop: "Dropsatz",
  failure: "Muskelversagen"
};

function parseNumber(value: string, integer = false) {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return integer ? Math.round(parsed) : parsed;
}

function parseReps(value: string) {
  const parsed = parseNumber(value, true);
  return parsed && parsed > 0 ? parsed : null;
}

function parseRir(value: string) {
  const parsed = parseNumber(value, true);
  return parsed == null ? null : Math.min(10, parsed);
}

function formatSeconds(value: number) {
  const seconds = Math.max(0, value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function elapsed(startedAt: string, now: number) {
  return formatSeconds(Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000)));
}

function normalizeName(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("de-DE");
}

function normalizeExercise(exercise: SessionExercise): SessionExercise {
  const counts: Record<SetType, number> = { warmup: 0, working: 0, drop: 0, failure: 0 };
  return {
    ...exercise,
    sets: [...exercise.sets]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((set, index) => ({
        ...set,
        setNumber: ++counts[set.setType],
        sortOrder: index
      }))
  };
}

function normalizeDraft(exercises: SessionExercise[], lastActivityAt = new Date().toISOString()): ActiveWorkoutDraft {
  return {
    version: 2,
    lastActivityAt,
    sessionExercises: exercises.map((exercise, index) => ({
      ...normalizeExercise(exercise),
      sortOrder: index
    }))
  };
}

function previousSet(logs: WorkoutLog[], exercise: SessionExercise, set: SessionSet) {
  for (const log of logs) {
    const exerciseLog = log.exerciseLogs.find((entry) => {
      const loggedName = entry.substitutionName ?? entry.exercise?.name;
      return Boolean(loggedName && normalizeName(loggedName) === normalizeName(exercise.name));
    });
    const match = exerciseLog?.sets.find(
      (entry) => entry.setType === set.setType && entry.setNumber === set.setNumber
    );
    if (match) return match;
  }
  return null;
}

export function metricDelta(current: number | null, previous: number | null) {
  if (current == null || previous == null || current === previous) return null;
  return { direction: current > previous ? "up" as const : "down" as const, amount: Math.abs(current - previous) };
}

export function startDecision(slot: TrainingScheduleSlot | null, today: string) {
  if (!slot) return "additional" as const;
  if (slot.date === today && slot.status === "planned") return "scheduled" as const;
  return "choose" as const;
}

function formatDelta(value: number) {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);
}

export function workoutDurationMinutes(startedAt: string, endedAt: string, idleMinutes = 0) {
  const elapsedMinutes = Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000);
  return Math.max(1, elapsedMinutes - idleMinutes);
}

export function hasWorkoutEntries(draft: ActiveWorkoutDraft, includeEnteredSets = false) {
  return draft.sessionExercises.some((exercise) =>
    exercise.status === "active" && exercise.sets.some((set) =>
      set.status === "completed" || (includeEnteredSets && (set.weight != null || set.reps != null))
    )
  );
}

function workoutInput(
  activeWorkout: ActiveWorkout,
  draft: ActiveWorkoutDraft,
  notes: string,
  options: { endedAt?: Date; idleMinutes?: number; includeEnteredSets?: boolean } = {}
): WorkoutLogInput {
  const endedAt = options.endedAt ?? new Date();
  return {
    activeWorkoutId: activeWorkout.id,
    workoutDayId: activeWorkout.trainingDayId,
    performedAt: endedAt.toISOString(),
    durationMinutes: workoutDurationMinutes(activeWorkout.startedAt, endedAt.toISOString(), options.idleMinutes),
    notes: notes.trim() || null,
    exerciseLogs: draft.sessionExercises
      .filter((exercise) => exercise.status === "active")
      .flatMap((exercise) => {
        const sets: SetLogInput[] = exercise.sets
          .filter((set) => set.status === "completed" || (options.includeEnteredSets && (set.weight != null || set.reps != null)))
          .map((set) => ({
            setType: set.setType,
            setNumber: set.setNumber,
            weightKg: set.weight,
            reps: set.reps,
            rir: set.rir
          }));
        if (!sets.length) return [];
        return [{
          exerciseId: exercise.sourceExerciseId,
          substitutionName: exercise.sourceExerciseId ? null : exercise.name,
          notes: exercise.notes?.trim() || null,
          sets
        }];
      })
  };
}

function summaryFor(input: WorkoutLogInput): WorkoutSummary {
  const sets = input.exerciseLogs.flatMap((exercise) => exercise.sets);
  return {
    durationMinutes: input.durationMinutes,
    movedWeightKg: sets.reduce((sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0), 0),
    exerciseCount: input.exerciseLogs.length,
    setCount: sets.length,
    repCount: sets.reduce((sum, set) => sum + (set.reps ?? 0), 0)
  };
}

function vibrate(pattern: number | number[]) {
  if ("vibrate" in navigator) navigator.vibrate(pattern);
}

export default function WorkoutLoggerPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const weekStart = currentWeekStart();
  const todayKey = localDateKey();
  const [selectedDayId, setSelectedDayId] = useState(() => searchParams.get("day") ?? "");
  const [startChoice, setStartChoice] = useState<StartChoice | null>(null);
  const [draft, setDraft] = useState<ActiveWorkoutDraft | null>(null);
  const [notes, setNotes] = useState("");
  const [restTimer, setRestTimer] = useState<ActiveWorkoutRestTimer | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [saveError, setSaveError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [online, setOnline] = useState(navigator.onLine);
  const [summary, setSummary] = useState<WorkoutSummary | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editingSet, setEditingSet] = useState<{ exerciseId: string; setId: string } | null>(null);
  const [exerciseMenuId, setExerciseMenuId] = useState<string | null>(null);
  const [replacementName, setReplacementName] = useState("");
  const [adHocOpen, setAdHocOpen] = useState(false);
  const [adHocName, setAdHocName] = useState("");
  const [adHocSets, setAdHocSets] = useState(3);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [permanentReplace, setPermanentReplace] = useState(false);
  const [draggedExerciseId, setDraggedExerciseId] = useState<string | null>(null);
  const hydratedId = useRef<string | null>(null);
  const revision = useRef(0);
  const saveGeneration = useRef(0);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const latestPayload = useRef<{ notes: string | null; draft: ActiveWorkoutDraft; restTimer: ActiveWorkoutRestTimer | null } | null>(null);
  const lastSavedPayload = useRef<typeof latestPayload.current>(null);
  const skipSave = useRef(false);
  const notifiedTimerSet = useRef<string | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(localStorage.getItem("fatness.restNotifications") === "1");
  const autoFinishTriggered = useRef(false);
  const autoFinishInFlight = useRef(false);

  const { data: days = fallbackPlan as TrainingDay[] } = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const { data: logs = [] } = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });
  const { data: activeResult } = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const activeWorkout = activeResult?.activeWorkout ?? null;
  const { data: schedule } = useQuery({
    queryKey: ["trainingSchedule", weekStart],
    queryFn: () => fetchTrainingSchedule(weekStart)
  });
  const { data: progressionResult } = useQuery({
    queryKey: ["progression", "trainingDay", activeWorkout?.trainingDayId],
    queryFn: () => fetchTrainingDayProgression(activeWorkout!.trainingDayId),
    enabled: Boolean(activeWorkout?.trainingDayId)
  });
  const todaySlot = schedule?.slots.find((slot) => slot.date === todayKey) ?? null;
  const suggestedDay = todaySlot?.status === "planned" ? todaySlot.trainingDay : null;
  const selectedDay = days.find((day) => day.id === selectedDayId) ?? suggestedDay ?? days[0];
  const progressionByExerciseId = new Map((progressionResult?.recommendations ?? []).map((entry) => [entry.exerciseId, entry]));
  const orderedExercises = useMemo(
    () => [...(draft?.sessionExercises ?? [])].sort((left, right) => left.sortOrder - right.sortOrder),
    [draft]
  );
  const menuExercise = orderedExercises.find((exercise) => exercise.sessionExerciseId === exerciseMenuId) ?? null;
  const setEditExercise = orderedExercises.find((exercise) => exercise.sessionExerciseId === editingSet?.exerciseId);
  const setEdit = setEditExercise?.sets.find((set) => set.sessionSetId === editingSet?.setId);
  const restRemaining = restTimer ? Math.ceil((new Date(restTimer.endsAt).getTime() - now) / 1000) : 0;

  function replaceFromServer(serverWorkout: ActiveWorkout, stale = false) {
    saveGeneration.current += 1;
    revision.current = serverWorkout.revision;
    hydratedId.current = serverWorkout.id;
    skipSave.current = true;
    setDraft(serverWorkout.draft);
    autoFinishTriggered.current = false;
    autoFinishInFlight.current = false;
    setNotes(serverWorkout.notes ?? "");
    setRestTimer(serverWorkout.restTimer);
    setExpanded(new Set(serverWorkout.draft?.sessionExercises.filter((exercise) => exercise.status === "active").slice(0, 1).map((exercise) => exercise.sessionExerciseId)));
    queryClient.setQueryData<ActiveWorkoutQueryData>(["activeWorkout"], { activeWorkout: serverWorkout });
    if (stale) {
      setSaveStatus("error");
      setSaveError("Der Serverstand war neuer. Deine Ansicht wurde sicher aktualisiert.");
      showToast("Neuerer Trainingsstand geladen. Bitte prüfe deine Eingaben.", "error");
    } else {
      setSaveStatus("saved");
      setSaveError("");
    }
  }

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!supportsPushNotifications()) return;
    void hasRestNotificationSubscription().then((enabled) => {
      localStorage.setItem("fatness.restNotifications", enabled ? "1" : "0");
      setNotificationsEnabled(enabled);
    });
  }, []);

  useEffect(() => {
    if (activeWorkout && hydratedId.current !== activeWorkout.id) {
      replaceFromServer(activeWorkout);
      return;
    }
    if (!activeWorkout && hydratedId.current) {
      hydratedId.current = null;
      saveGeneration.current += 1;
      setDraft(null);
      setNotes("");
      setRestTimer(null);
    }
  }, [activeWorkout]);

  useEffect(() => {
    if (!selectedDayId && suggestedDay?.id) setSelectedDayId(suggestedDay.id);
  }, [selectedDayId, suggestedDay?.id]);

  useEffect(() => {
    if (!activeWorkout || !draft || hydratedId.current !== activeWorkout.id) return;
    const payload = { notes: notes.trim() || null, draft, restTimer };
    latestPayload.current = payload;
    if (skipSave.current) {
      skipSave.current = false;
      lastSavedPayload.current = payload;
      return;
    }
    if (!online) {
      setSaveStatus("error");
      setSaveError("Offline: Änderungen können erst wieder online gespeichert werden.");
      return;
    }
    const generation = saveGeneration.current;
    setSaveStatus("saving");
    setSaveError("");
    const timeout = window.setTimeout(() => {
      saveChain.current = saveChain.current.then(async () => {
        if (generation !== saveGeneration.current) return;
        try {
          const result = await updateActiveWorkout({ expectedRevision: revision.current, ...payload });
          if (generation !== saveGeneration.current) return;
          revision.current = result.activeWorkout.revision;
          lastSavedPayload.current = payload;
          queryClient.setQueryData<ActiveWorkoutQueryData>(["activeWorkout"], { activeWorkout: result.activeWorkout });
          if (latestPayload.current === payload) setSaveStatus("saved");
        } catch (error) {
          if (error instanceof StaleWorkoutDraftError) {
            replaceFromServer(error.activeWorkout, true);
            return;
          }
          setSaveStatus("error");
          setSaveError(error instanceof Error ? error.message : "Trainingsstand konnte nicht gespeichert werden.");
        }
      });
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [activeWorkout?.id, draft, notes, online, restTimer]);

  useEffect(() => () => {
    const payload = latestPayload.current;
    const generation = saveGeneration.current;
    if (!payload || !navigator.onLine) return;
    saveChain.current = saveChain.current.then(async () => {
      if (generation !== saveGeneration.current || lastSavedPayload.current === payload) return;
      try {
        const result = await updateActiveWorkout({ expectedRevision: revision.current, ...payload });
        revision.current = result.activeWorkout.revision;
        lastSavedPayload.current = payload;
      } catch {
        // The next page load retrieves the authoritative server draft.
      }
    });
  }, []);

  useEffect(() => {
    if (restTimer?.status === "running" && restRemaining <= 0) {
      setRestTimer({ ...restTimer, status: "finished" });
    }
  }, [restRemaining, restTimer]);

  useEffect(() => {
    if (!restTimer || restTimer.status !== "finished" || notifiedTimerSet.current === restTimer.setKey) return;
    notifiedTimerSet.current = restTimer.setKey;
    vibrate([200, 100, 200]);
  }, [restTimer]);

  function syncRestNotification(timer: ActiveWorkoutRestTimer) {
    if (!notificationsEnabled || !activeWorkout) return;
    void scheduleRestNotification(activeWorkout.id, timer).catch(() => {
      showToast("Pausen-Benachrichtigung konnte nicht geplant werden.", "error");
    });
  }

  function cancelScheduledRestNotification(timer: ActiveWorkoutRestTimer) {
    if (!notificationsEnabled || !activeWorkout) return;
    void cancelRestNotification(activeWorkout.id, timer).catch(() => {
      showToast("Pausen-Benachrichtigung konnte nicht abgebrochen werden.", "error");
    });
  }

  function finishRestTimer(timer: ActiveWorkoutRestTimer) {
    cancelScheduledRestNotification(timer);
    setRestTimer({ ...timer, status: "finished" });
  }

  function extendRestTimer(timer: ActiveWorkoutRestTimer) {
    const extended = { ...timer, endsAt: new Date(new Date(timer.endsAt).getTime() + 30000).toISOString() };
    setRestTimer(extended);
    syncRestNotification(extended);
  }

  function dismissRestTimer(timer: ActiveWorkoutRestTimer) {
    cancelScheduledRestNotification(timer);
    setRestTimer(null);
  }

  function changeExercise(sessionExerciseId: string, updater: (exercise: SessionExercise) => SessionExercise) {
    setDraft((current) => current
      ? normalizeDraft(current.sessionExercises.map((exercise) =>
          exercise.sessionExerciseId === sessionExerciseId ? updater(exercise) : exercise
        ))
      : current
    );
  }

  function changeNotes(value: string) {
    setNotes(value);
    setDraft((current) => current ? { ...current, lastActivityAt: new Date().toISOString() } : current);
  }

  function changeSet(exerciseId: string, setId: string, patch: Partial<SessionSet>) {
    changeExercise(exerciseId, (exercise) => normalizeExercise({
      ...exercise,
      sets: exercise.sets.map((set) => set.sessionSetId === setId ? { ...set, ...patch } : set)
    }));
  }

  function startTimer(set: SessionSet, exerciseName: string) {
    const startedAt = new Date();
    const durationSeconds = set.setType === "warmup" ? WARMUP_REST_SECONDS : WORKING_REST_SECONDS;
    notifiedTimerSet.current = null;
    const timer: ActiveWorkoutRestTimer = {
      setKey: set.sessionSetId,
      label: `${exerciseName}: ${SET_TYPE_LABELS[set.setType]} ${set.setNumber}`,
      durationSeconds,
      startedAt: startedAt.toISOString(),
      endsAt: new Date(startedAt.getTime() + durationSeconds * 1000).toISOString(),
      status: "running"
    };
    if (restTimer?.status === "running") cancelScheduledRestNotification(restTimer);
    setRestTimer(timer);
    syncRestNotification(timer);
  }

  function toggleSet(exercise: SessionExercise, set: SessionSet) {
    const completed = set.status === "completed";
    changeSet(exercise.sessionExerciseId, set.sessionSetId, {
      status: completed ? "pending" : "completed",
      completedAt: completed ? null : new Date().toISOString()
    });
    if (completed) {
      if (restTimer?.setKey === set.sessionSetId) dismissRestTimer(restTimer);
    } else {
      vibrate(35);
      startTimer(set, exercise.name);
    }
  }

  function moveExercise(id: string, direction: -1 | 1) {
    setDraft((current) => {
      if (!current) return current;
      const exercises = [...current.sessionExercises].sort((a, b) => a.sortOrder - b.sortOrder);
      const index = exercises.findIndex((exercise) => exercise.sessionExerciseId === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= exercises.length) return current;
      [exercises[index], exercises[target]] = [exercises[target], exercises[index]];
      return normalizeDraft(exercises);
    });
  }

  function moveDraggedExercise(targetId: string) {
    if (!draggedExerciseId || draggedExerciseId === targetId) return;
    setDraft((current) => {
      if (!current) return current;
      const exercises = [...current.sessionExercises].sort((a, b) => a.sortOrder - b.sortOrder);
      const from = exercises.findIndex((exercise) => exercise.sessionExerciseId === draggedExerciseId);
      const to = exercises.findIndex((exercise) => exercise.sessionExerciseId === targetId);
      if (from < 0 || to < 0) return current;
      const [moved] = exercises.splice(from, 1);
      exercises.splice(to, 0, moved);
      return normalizeDraft(exercises);
    });
    setDraggedExerciseId(null);
  }

  function replaceToday() {
    if (!menuExercise || !replacementName.trim()) return;
    changeExercise(menuExercise.sessionExerciseId, (exercise) => ({
      ...exercise,
      replacedSourceExerciseId: exercise.replacedSourceExerciseId ?? exercise.sourceExerciseId,
      sourceExerciseId: null,
      name: replacementName.trim()
    }));
    setExerciseMenuId(null);
    setReplacementName("");
    showToast("Übung nur für heute ersetzt.");
  }

  async function replacePermanently() {
    if (!menuExercise?.sourceExerciseId || !replacementName.trim()) return;
    try {
      await updateExercise(menuExercise.sourceExerciseId, {
        name: replacementName.trim()
      });
      changeExercise(menuExercise.sessionExerciseId, (exercise) => ({ ...exercise, name: replacementName.trim() }));
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      showToast("Übung im Plan ersetzt.");
      setExerciseMenuId(null);
      setReplacementName("");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Plan konnte nicht geändert werden.", "error");
    } finally {
      setPermanentReplace(false);
    }
  }

  function addAdHocExercise() {
    const name = adHocName.trim();
    if (!name || adHocSets < 1) return;
    const exerciseId = crypto.randomUUID();
    const exercise: SessionExercise = {
      sessionExerciseId: exerciseId,
      sourceExerciseId: null,
      replacedSourceExerciseId: null,
      name,
      sortOrder: orderedExercises.length,
      status: "active",
      notes: null,
      target: { warmupSets: 0, workingSets: adHocSets, repMin: 6, repMax: 12 },
      sets: Array.from({ length: adHocSets }, (_, index) => ({
        sessionSetId: crypto.randomUUID(),
        setType: "working" as const,
        setNumber: index + 1,
        sortOrder: index,
        weight: null,
        reps: null,
        rir: null,
        completedAt: null,
        status: "pending" as const
      }))
    };
    setDraft((current) => current ? normalizeDraft([...current.sessionExercises, exercise]) : current);
    setExpanded((current) => new Set(current).add(exerciseId));
    setAdHocName("");
    setAdHocSets(3);
    setAdHocOpen(false);
    showToast("Übung nur für heute hinzugefügt.");
  }

  async function requestNotifications() {
    try {
      await enableRestNotifications();
      localStorage.setItem("fatness.restNotifications", "1");
      setNotificationsEnabled(true);
      if (activeWorkout && restTimer?.status === "running") {
        await scheduleRestNotification(activeWorkout.id, restTimer);
      }
      showToast("Pausen-Benachrichtigungen aktiviert.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Benachrichtigungen konnten nicht aktiviert werden.", "error");
    }
  }

  const startMutation = useMutation({
    mutationFn: ({ trainingDayId, scheduledForDate }: { trainingDayId: string; scheduledForDate: string | null }) =>
      startActiveWorkout(trainingDayId, scheduledForDate),
    onSuccess: async (result) => {
      replaceFromServer(result.activeWorkout);
      await queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] });
    },
    onError: (error) => {
      if (error instanceof ActiveWorkoutConflictError) {
        replaceFromServer(error.activeWorkout);
        showToast("Das bereits laufende Training wurde geöffnet.", "error");
        return;
      }
      showToast(error instanceof Error ? error.message : "Training konnte nicht gestartet werden.", "error");
    }
  });

  function startSelectedDay(day: TrainingDay) {
    if (!day.id) return;
    const slot = schedule?.slots.find((candidate) => candidate.trainingDay?.id === day.id) ?? null;
    const decision = startDecision(slot, todayKey);
    if (decision === "scheduled") {
      startMutation.mutate({ trainingDayId: day.id, scheduledForDate: slot!.date });
      return;
    }
    if (decision === "choose") {
      setStartChoice({ day, slot });
      return;
    }
    startMutation.mutate({ trainingDayId: day.id, scheduledForDate: null });
  }

  function confirmStart(scheduledForDate: string | null) {
    const dayId = startChoice?.day.id;
    if (!dayId) return;
    setStartChoice(null);
    startMutation.mutate({ trainingDayId: dayId, scheduledForDate });
  }

  const finishMutation = useMutation({
    mutationFn: createWorkoutLog,
    onSuccess: async (_result, input) => {
      vibrate([80, 60, 180]);
      setSummary(summaryFor(input));
      hydratedId.current = null;
      setDraft(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["activeWorkout"] }),
        queryClient.invalidateQueries({ queryKey: ["workoutLogs"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingPlan"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingPlans"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] }),
        queryClient.invalidateQueries({ queryKey: ["exerciseProgress"] }),
        queryClient.invalidateQueries({ queryKey: ["progression"] })
      ]);
      showToast(autoFinishInFlight.current
        ? "Training nach 15 Minuten Inaktivität automatisch gespeichert."
        : "Training gespeichert.");
      autoFinishInFlight.current = false;
    },
    onError: (error) => {
      autoFinishTriggered.current = false;
      autoFinishInFlight.current = false;
      showToast(error instanceof Error ? error.message : "Training konnte nicht gespeichert werden.", "error");
    }
  });

  useEffect(() => {
    if (!activeWorkout || !draft || !online || finishMutation.isPending || autoFinishTriggered.current) return;
    const lastActivityAt = new Date(draft.lastActivityAt ?? activeWorkout.updatedAt).getTime();
    if (!Number.isFinite(lastActivityAt) || now - lastActivityAt < INACTIVITY_TIMEOUT_MS) return;
    if (!hasWorkoutEntries(draft, true)) return;

    autoFinishTriggered.current = true;
    autoFinishInFlight.current = true;
    const automaticEnd = new Date(lastActivityAt + INACTIVITY_TIMEOUT_MS);
    finishMutation.mutate(workoutInput(activeWorkout, draft, notes, {
      endedAt: automaticEnd,
      idleMinutes: INACTIVITY_TIMEOUT_MINUTES,
      includeEnteredSets: true
    }));
  }, [activeWorkout, draft, finishMutation, notes, now, online]);

  const discardMutation = useMutation({
    mutationFn: deleteActiveWorkout,
    onSuccess: async () => {
      hydratedId.current = null;
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
      showToast("Training verworfen.");
    },
    onError: (error) => showToast(error instanceof Error ? error.message : "Training konnte nicht verworfen werden.", "error")
  });

  function confirmFinish() {
    setConfirmAction(null);
    if (!activeWorkout || !draft || !online) return;
    finishMutation.mutate(workoutInput(activeWorkout, draft, notes));
  }

  if (summary) {
    return (
      <section className="page wl-page">
        <section className="wl-summary">
          <Trophy size={36} />
          <p className="eyebrow">Training beendet</p>
          <h1>Stark abgeschlossen</h1>
          <div className="summary-grid">
            <div><span>Dauer</span><strong>{summary.durationMinutes} Min.</strong></div>
            <div><span>Volumen</span><strong>{summary.movedWeightKg.toLocaleString("de-DE")} kg</strong></div>
            <div><span>Übungen</span><strong>{summary.exerciseCount}</strong></div>
            <div><span>Sätze</span><strong>{summary.setCount}</strong></div>
            <div><span>Wiederholungen</span><strong>{summary.repCount}</strong></div>
          </div>
          <Link className="primary-link" to="/today">Zur Übersicht</Link>
        </section>
      </section>
    );
  }

  if (!activeWorkout || !draft) {
    return (
      <section className="page wl-page">
        <p className="eyebrow">Workout Logger V2</p>
        <h1>Training starten</h1>
        <p className="muted">Starte die heutige Planung oder wähle frei eine andere Einheit. Start und Fortsetzen benötigen eine Online-Verbindung.</p>
        {!online ? <p className="error">Du bist offline. Training starten ist deaktiviert.</p> : null}
        {suggestedDay ? (
          <article className="wl-start-card">
            <div><small>Vorgeschlagene Einheit</small><h2>{suggestedDay.title}</h2><p>{suggestedDay.focus}</p></div>
            <button disabled={!online || !suggestedDay.id || startMutation.isPending} onClick={() => startSelectedDay(suggestedDay)}>
              {startMutation.isPending ? "Wird gestartet ..." : "Training starten"}
            </button>
          </article>
        ) : null}
        <div className="wl-start-picker">
          <label>
            Einheit auswählen
            <select value={selectedDay?.id ?? ""} onChange={(event) => setSelectedDayId(event.target.value)}>
              {days.map((day, index) => (
                <option key={day.id ?? `${day.title}-${index}`} value={day.id ?? ""}>
                  {day.weekday ? `${weekdayLabel(day.weekday)}: ` : ""}{day.title} - {day.focus}
                </option>
              ))}
            </select>
          </label>
          <button className="secondary-button" disabled={!online || !selectedDay?.id || startMutation.isPending} onClick={() => selectedDay && startSelectedDay(selectedDay)}>
            Auswahl starten
          </button>
        </div>
        <Dialog open={Boolean(startChoice)} title="Wie soll das Training zählen?" onClose={() => !startMutation.isPending && setStartChoice(null)}>
          {startChoice ? (
            <div className="wl-dialog-form wl-schedule-choice">
              <p>
                <strong>{startChoice.day.title}</strong> ist für {startChoice.slot ? weekdayLabel(startChoice.slot.weekday) : "keinen festen Tag"} eingeplant.
                {startChoice.slot?.status === "completed" ? " Diese Einheit ist diese Woche bereits erledigt." : " Du kannst den Termin verwenden oder zusätzlich trainieren."}
              </p>
              {startChoice.slot && startChoice.slot.status !== "completed" ? (
                <button disabled={startMutation.isPending} onClick={() => confirmStart(startChoice.slot!.date)} type="button">
                  Als {weekdayLabel(startChoice.slot.weekday)}-Einheit zählen
                </button>
              ) : null}
              <button className="secondary-button" disabled={startMutation.isPending} onClick={() => confirmStart(null)} type="button">Als zusätzliches Training starten</button>
              <button className="wl-dialog-cancel" disabled={startMutation.isPending} onClick={() => setStartChoice(null)} type="button">Abbrechen</button>
            </div>
          ) : null}
        </Dialog>
      </section>
    );
  }

  return (
    <section className="page wl-page">
      <header className="wl-header">
        <div>
          <p className="eyebrow">Aktives Training</p>
          <h1>{activeWorkout.trainingDay.title}</h1>
          <p>{activeWorkout.trainingDay.focus}</p>
        </div>
        <button aria-label="Training verwerfen" className="wl-icon-button wl-danger-icon" onClick={() => setConfirmAction("discard")} type="button"><Trash2 size={20} /></button>
      </header>

      <div className="wl-session-bar">
        <span><Clock3 size={17} /> <strong>{elapsed(activeWorkout.startedAt, now)}</strong></span>
        <span className={`wl-save-status wl-save-${saveStatus}`}>
          {saveStatus === "saving" ? "Wird gespeichert ..." : saveStatus === "saved" ? "Gespeichert" : "Speicherfehler"}
        </span>
      </div>
      {saveError ? <p className="error">{saveError}</p> : null}
      {!online ? <p className="error">Offline: Änderungen und Abschluss sind deaktiviert.</p> : null}

      {restTimer && restTimer.status !== "dismissed" ? (
        <aside className={`wl-rest ${restTimer.status}`}>
          <div><small>{restTimer.status === "finished" ? "Pause fertig" : "Pause"}</small><strong>{restTimer.label}</strong></div>
          <b>{restTimer.status === "finished" ? "00:00" : formatSeconds(restRemaining)}</b>
          <div className="wl-rest-actions">
            {restTimer.status === "running" ? <button onClick={() => finishRestTimer(restTimer)} type="button">Beenden</button> : null}
            {restTimer.status === "running" ? <button onClick={() => extendRestTimer(restTimer)} type="button">+30 Sek.</button> : null}
            <button onClick={() => dismissRestTimer(restTimer)} type="button">Ausblenden</button>
          </div>
        </aside>
      ) : null}

      {!notificationsEnabled && supportsPushNotifications() ? (
        <button className="secondary-button wl-notification" onClick={requestNotifications} type="button"><Bell size={18} /> Pausen-Benachrichtigungen</button>
      ) : null}

      <label className="wl-workout-notes">
        Trainingsnotiz
        <textarea placeholder="Optional ..." value={notes} onChange={(event) => changeNotes(event.target.value)} />
      </label>

      <div className="wl-exercises">
        {orderedExercises.map((exercise, exerciseIndex) => {
          const isExpanded = expanded.has(exercise.sessionExerciseId);
          const completedSets = exercise.sets.filter((set) => set.status === "completed").length;
          const progression = exercise.sourceExerciseId ? progressionByExerciseId.get(exercise.sourceExerciseId) : undefined;
          return (
            <article
              className={`wl-exercise ${exercise.status === "skipped" ? "is-skipped" : ""}`}
              draggable
              key={exercise.sessionExerciseId}
              onDragStart={() => setDraggedExerciseId(exercise.sessionExerciseId)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => moveDraggedExercise(exercise.sessionExerciseId)}
            >
              <header className="wl-exercise-header">
                <GripVertical aria-hidden="true" className="wl-grip" size={19} />
                <button className="wl-exercise-toggle" onClick={() => setExpanded((current) => {
                  const next = new Set(current);
                  if (next.has(exercise.sessionExerciseId)) next.delete(exercise.sessionExerciseId); else next.add(exercise.sessionExerciseId);
                  return next;
                })} type="button">
                  <span>
                    <strong>{exercise.name}</strong>
                    <small>{exercise.status === "skipped" ? "Heute übersprungen" : `${completedSets}/${exercise.sets.length} Sätze`}</small>
                    {progression ? (
                      <span className={`wl-recommendation is-${progression.recommendation}`} title={progression.message}>
                        {progression.recommendation === "increase_weight" ? <ArrowUp size={13} /> : null}
                        {progression.recommendation === "lower_weight" ? <ArrowDown size={13} /> : null}
                        {progression.recommendation === "increase_weight" ? "Gewicht erhöhen" : progression.recommendation === "lower_weight" ? "Gewicht reduzieren" : progression.recommendation === "same_weight" ? "Gewicht halten" : "Mehr Daten nötig"}
                      </span>
                    ) : null}
                  </span>
                  {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                </button>
                <button aria-label={`Menü für ${exercise.name}`} className="wl-icon-button" onClick={() => {
                  setExerciseMenuId(exercise.sessionExerciseId);
                  setReplacementName(exercise.name);
                }} type="button"><MoreVertical size={20} /></button>
              </header>

              {isExpanded ? (
                <div className="wl-exercise-body">
                  <div className="wl-set-head"><span>Satz</span><span>Vorher</span><span>kg</span><span>Wdh.</span><span>OK</span></div>
                  {exercise.sets.map((set) => {
                    const previous = previousSet(logs, exercise, set);
                    const weightProgress = metricDelta(set.weight, previous?.weightKg ?? null);
                    const repProgress = metricDelta(set.reps, previous?.reps ?? null);
                    return (
                      <div className={`wl-set-row ${set.setType === "warmup" ? "is-warmup" : ""} ${set.status === "completed" ? "is-complete" : ""}`} key={set.sessionSetId}>
                        <button className="wl-set-type" onClick={() => setEditingSet({ exerciseId: exercise.sessionExerciseId, setId: set.sessionSetId })} type="button">
                          <span>{SET_TYPE_LABELS[set.setType]}</span><b>{set.setNumber}</b><Settings2 size={14} />
                        </button>
                        <span className="wl-previous">{previous ? `${previous.weightKg ?? "-"} × ${previous.reps ?? "-"}` : "-"}</span>
                        <input aria-label={`${exercise.name}, Satz ${set.setNumber}, Gewicht`} disabled={exercise.status === "skipped"} inputMode="decimal" placeholder="kg" value={set.weight ?? ""} onChange={(event) => changeSet(exercise.sessionExerciseId, set.sessionSetId, { weight: parseNumber(event.target.value) })} />
                        <input aria-label={`${exercise.name}, Satz ${set.setNumber}, Wiederholungen`} disabled={exercise.status === "skipped"} inputMode="numeric" placeholder="Wdh." value={set.reps ?? ""} onChange={(event) => changeSet(exercise.sessionExerciseId, set.sessionSetId, { reps: parseReps(event.target.value) })} />
                        <button aria-label={set.status === "completed" ? "Satz als offen markieren" : "Satz abschließen"} aria-pressed={set.status === "completed"} className="wl-set-check" disabled={exercise.status === "skipped"} onClick={() => toggleSet(exercise, set)} type="button">{set.status === "completed" ? <Check size={19} /> : null}</button>
                        {(weightProgress || repProgress) ? (
                          <div className="wl-progress" title="Vergleich mit dem passenden Satz im letzten Training">
                            {weightProgress ? (
                              <span aria-label={`Gewicht ${weightProgress.direction === "up" ? "gestiegen" : "gesunken"} um ${formatDelta(weightProgress.amount)} Kilogramm`} className={`is-${weightProgress.direction}`}>
                                {weightProgress.direction === "up" ? <ArrowUp size={11} /> : <ArrowDown size={11} />}{formatDelta(weightProgress.amount)} kg
                              </span>
                            ) : null}
                            {repProgress ? (
                              <span aria-label={`Wiederholungen ${repProgress.direction === "up" ? "gestiegen" : "gesunken"} um ${formatDelta(repProgress.amount)}`} className={`is-${repProgress.direction}`}>
                                {repProgress.direction === "up" ? <ArrowUp size={11} /> : <ArrowDown size={11} />}{formatDelta(repProgress.amount)} Wdh.
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  <button className="wl-add-set" onClick={() => changeExercise(exercise.sessionExerciseId, (current) => normalizeExercise({
                    ...current,
                    sets: [...current.sets, {
                      sessionSetId: crypto.randomUUID(), setType: "working", setNumber: 1, sortOrder: current.sets.length,
                      weight: null, reps: null, rir: null, completedAt: null, status: "pending"
                    }]
                  }))} type="button"><Plus size={18} /> Satz hinzufügen</button>
                </div>
              ) : null}
              <span className="wl-order" aria-hidden="true">{exerciseIndex + 1}</span>
            </article>
          );
        })}
      </div>

      <button className="wl-add-exercise secondary-button" onClick={() => setAdHocOpen(true)} type="button"><Plus size={19} /> Übung nur für heute</button>
      <button className="sticky-submit wl-finish" disabled={!online || finishMutation.isPending} onClick={() => setConfirmAction("finish")} type="button">
        {finishMutation.isPending ? "Wird gespeichert ..." : "Training beenden"}
      </button>

      <Dialog open={Boolean(setEdit)} title="Satz bearbeiten" onClose={() => setEditingSet(null)}>
        {setEdit && setEditExercise ? (
          <div className="wl-dialog-form">
            <label>Satztyp<select value={setEdit.setType} onChange={(event) => changeSet(setEditExercise.sessionExerciseId, setEdit.sessionSetId, { setType: event.target.value as SetType })}>{Object.entries(SET_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>RIR (optional)<input inputMode="numeric" max="10" min="0" placeholder="0-10" value={setEdit.rir ?? ""} onChange={(event) => changeSet(setEditExercise.sessionExerciseId, setEdit.sessionSetId, { rir: parseRir(event.target.value) })} /></label>
            <div className="dialog-actions">
              <button className="danger-button" onClick={() => {
                changeExercise(setEditExercise.sessionExerciseId, (exercise) => normalizeExercise({ ...exercise, sets: exercise.sets.filter((set) => set.sessionSetId !== setEdit.sessionSetId) }));
                if (restTimer?.setKey === setEdit.sessionSetId) dismissRestTimer(restTimer);
                setEditingSet(null);
              }} type="button"><Trash2 size={17} /> Satz löschen</button>
              <button onClick={() => setEditingSet(null)} type="button">Fertig</button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(menuExercise)} title={menuExercise?.name ?? "Übung"} onClose={() => setExerciseMenuId(null)}>
        {menuExercise ? (
          <div className="wl-dialog-form">
            <label>Anderer Name für heute<input value={replacementName} onChange={(event) => setReplacementName(event.target.value)} /></label>
            <button onClick={replaceToday} type="button"><RotateCcw size={18} /> Nur heute ersetzen</button>
            <button className="secondary-button" disabled={!menuExercise.sourceExerciseId} onClick={() => setPermanentReplace(true)} type="button">Dauerhaft im Plan ersetzen</button>
            <label>Notiz<textarea placeholder="Hinweise für dieses Training" value={menuExercise.notes ?? ""} onChange={(event) => changeExercise(menuExercise.sessionExerciseId, (exercise) => ({ ...exercise, notes: event.target.value || null }))} /></label>
            <button className="secondary-button" onClick={() => changeExercise(menuExercise.sessionExerciseId, (exercise) => ({ ...exercise, status: exercise.status === "skipped" ? "active" : "skipped" }))} type="button">
              {menuExercise.status === "skipped" ? "Übung wieder einplanen" : "Übung heute überspringen"}
            </button>
            <div className="wl-move-buttons">
              <button className="secondary-button" disabled={menuExercise.sortOrder === 0} onClick={() => moveExercise(menuExercise.sessionExerciseId, -1)} type="button"><ArrowUp size={18} /> Nach oben</button>
              <button className="secondary-button" disabled={menuExercise.sortOrder === orderedExercises.length - 1} onClick={() => moveExercise(menuExercise.sessionExerciseId, 1)} type="button"><ArrowDown size={18} /> Nach unten</button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={adHocOpen} title="Übung für heute" onClose={() => setAdHocOpen(false)}>
        <div className="wl-dialog-form">
          <label>Name<input autoFocus placeholder="z. B. Kabelrudern" value={adHocName} onChange={(event) => setAdHocName(event.target.value)} /></label>
          <label>Anzahl Arbeitssätze<input inputMode="numeric" min="1" value={adHocSets} onChange={(event) => setAdHocSets(Math.max(1, Number(event.target.value) || 1))} /></label>
          <button disabled={!adHocName.trim()} onClick={addAdHocExercise} type="button"><Plus size={18} /> Hinzufügen</button>
          <small className="muted">Diese Übung verändert deinen Trainingsplan nicht.</small>
        </div>
      </Dialog>

      <ConfirmDialog
        confirmLabel="Training speichern"
        description="Nur abgeschlossene Sätze aktiver Übungen werden gespeichert. Offene Sätze dürfen bleiben."
        onClose={() => setConfirmAction(null)}
        onConfirm={confirmFinish}
        open={confirmAction === "finish"}
        pending={finishMutation.isPending}
        title="Training wirklich beenden?"
      />
      <ConfirmDialog
        confirmLabel="Training verwerfen"
        description="Der aktive Trainingsentwurf und alle heutigen Eingaben werden endgültig gelöscht."
        onClose={() => setConfirmAction(null)}
        onConfirm={() => { setConfirmAction(null); discardMutation.mutate(); }}
        open={confirmAction === "discard"}
        pending={discardMutation.isPending}
        title="Training verwerfen?"
      />
      <ConfirmDialog
        confirmLabel="Im Plan ersetzen"
        description={`„${menuExercise?.name ?? "Übung"}“ wird im Trainingsplan dauerhaft in „${replacementName.trim()}“ umbenannt. Der Server kann Planänderungen während eines laufenden Trainings ablehnen.`}
        onClose={() => setPermanentReplace(false)}
        onConfirm={replacePermanently}
        open={permanentReplace}
        title="Plan dauerhaft ändern?"
      />
    </section>
  );
}
