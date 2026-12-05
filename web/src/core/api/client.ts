import { clearSession, getToken, saveSession, type User } from "../auth/session";
import { readCache, removeCache, writeCache } from "../cache/cache";
import type { ActiveWorkout, ActiveWorkoutDraft, ActiveWorkoutRestTimer, CardioLog, CardioLogInput, ExerciseProgressResponse, ExerciseProgression, GymOccupancyCurrent, GymOccupancyStatistics, ProgressRange, TrainingDay, TrainingPlan, TrainingPlanImport, TrainingScheduleWeek, Weekday, WorkoutLog, WorkoutLogInput } from "../models/types";

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export class ActiveWorkoutConflictError extends Error {
  activeWorkout: ActiveWorkout;

  constructor(message: string, activeWorkout: ActiveWorkout) {
    super(message);
    this.name = "ActiveWorkoutConflictError";
    this.activeWorkout = activeWorkout;
  }
}

export class StaleWorkoutDraftError extends Error {
  constructor(public activeWorkout: ActiveWorkout) {
    super("Der Trainingsstand wurde zwischenzeitlich geändert.");
    this.name = "StaleWorkoutDraftError";
  }
}

export class ApiError extends Error {
  constructor(public status: number, public code?: string, message = "Anfrage fehlgeschlagen") {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 409 && body?.error?.code === "ACTIVE_WORKOUT_EXISTS" && body?.activeWorkout) {
      throw new ActiveWorkoutConflictError(body.error.message, body.activeWorkout);
    }
    if (response.status === 409 && body?.error?.code === "STALE_WORKOUT_DRAFT" && body?.activeWorkout) {
      throw new StaleWorkoutDraftError(body.activeWorkout);
    }
    if (response.status === 401 && token && !path.startsWith("/auth/")) {
      clearSession();
      window.location.assign("/login");
    }
    throw new ApiError(response.status, body?.error?.code, body?.error?.message ?? "Anfrage fehlgeschlagen");
  }

  return response.json() as Promise<T>;
}

export async function login(email: string, password: string) {
  const result = await request<{ accessToken: string; user: User }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  saveSession(result.accessToken, result.user);
  return result.user;
}

export async function logout() {
  return request<{ ok: true }>("/auth/logout", { method: "POST" });
}

export async function fetchTrainingPlan() {
  let result: { plan: TrainingPlan; days: TrainingDay[] };
  try {
    result = await request<{ plan: TrainingPlan; days: TrainingDay[] }>("/training-plan");
  } catch (error) {
    try {
      const cached = readCache<TrainingDay[]>("trainingPlan");
      if (cached) return cached;
    } catch {
      // Preserve the original network error if local storage is unavailable.
    }
    throw error;
  }
  try {
    writeCache("activeTrainingPlan", result.plan);
  } catch {
    // Reading server data still succeeds if local storage is unavailable.
  }
  try {
    writeCache("trainingPlan", result.days);
  } catch {
    // Reading server data still succeeds if local storage is unavailable.
  }
  return result.days;
}

export async function fetchTrainingPlans() {
  return request<{ activeTrainingPlanId: string | null; plans: TrainingPlan[] }>("/training-plans");
}

export async function createTrainingPlan(input: { name: string; description?: string | null; sourcePlanId?: string }) {
  return request<{ plan: TrainingPlan }>("/training-plans", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function importTrainingPlan(input: TrainingPlanImport) {
  return request<{ plan: TrainingPlan }>("/training-plans/import", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateTrainingPlan(planId: string, input: { name?: string; description?: string | null }) {
  return request<{ plan: TrainingPlan }>(`/training-plans/${planId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function activateTrainingPlan(planId: string) {
  return request<{ plan: TrainingPlan }>(`/training-plans/${planId}/activate`, {
    method: "POST"
  });
}

export async function deleteTrainingPlan(planId: string) {
  return request<{ ok: true }>(`/training-plans/${planId}`, {
    method: "DELETE"
  });
}

export async function addTrainingDay(planId: string, input: { title: string; focus: string; weekday?: Weekday | null }) {
  return request<{ day: TrainingDay }>(`/training-plans/${planId}/days`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateTrainingDay(dayId: string, input: { title?: string; focus?: string; weekday?: Weekday | null }) {
  return request<{ day: TrainingDay }>(`/training-plan/days/${dayId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function deleteTrainingDay(dayId: string) {
  return request<{ ok: true }>(`/training-plan/days/${dayId}`, { method: "DELETE" });
}

export async function reorderTrainingDays(planId: string, dayIds: string[]) {
  return request<{ ok: true }>(`/training-plans/${planId}/days/reorder`, {
    method: "PUT",
    body: JSON.stringify({ dayIds })
  });
}

export async function fetchWorkoutLogs() {
  let result: { workoutLogs: WorkoutLog[] };
  try {
    result = await request<{ workoutLogs: WorkoutLog[] }>("/workout-logs");
  } catch (error) {
    try {
      const cached = readCache<WorkoutLog[]>("workoutLogs");
      if (cached) return cached;
    } catch {
      // Preserve the original network error if local storage is unavailable.
    }
    throw error;
  }
  try {
    writeCache("workoutLogs", result.workoutLogs);
  } catch {
    // Reading server data still succeeds if local storage is unavailable.
  }
  return result.workoutLogs;
}

export async function fetchCardioLogs() {
  let result: { cardioLogs: CardioLog[] };
  try {
    result = await request<{ cardioLogs: CardioLog[] }>("/cardio-logs");
  } catch (error) {
    try {
      const cached = readCache<CardioLog[]>("cardioLogs");
      if (cached) return cached;
    } catch {
      // Preserve the original network error if local storage is unavailable.
    }
    throw error;
  }
  try {
    writeCache("cardioLogs", result.cardioLogs);
  } catch {
    // Reading server data still succeeds if local storage is unavailable.
  }
  return result.cardioLogs;
}

function sortByPerformedAt<T extends { performedAt: string }>(logs: T[]) {
  return logs.sort((left, right) => new Date(right.performedAt).getTime() - new Date(left.performedAt).getTime());
}

function cacheCardioLog(cardioLog: CardioLog) {
  try {
    const cached = readCache<CardioLog[]>("cardioLogs");
    if (!cached) return;
    writeCache("cardioLogs", sortByPerformedAt([cardioLog, ...cached.filter((entry) => entry.id !== cardioLog.id)]));
  } catch {
    // A successful server write must not fail just because local storage is unavailable.
  }
}

function cacheWorkoutLog(workoutLog: WorkoutLog) {
  try {
    const cached = readCache<WorkoutLog[]>("workoutLogs");
    if (!cached) return;
    writeCache("workoutLogs", sortByPerformedAt([workoutLog, ...cached.filter((entry) => entry.id !== workoutLog.id)]));
  } catch {
    // A successful server write must not fail just because local storage is unavailable.
  }
}

function clearCachedTrainingPresets() {
  const clearDays = (days: TrainingDay[]) => days.map((day) => ({
    ...day,
    exercises: day.exercises.map((exercise) => ({ ...exercise, setPresets: [] }))
  }));

  let activePlan: TrainingPlan | null = null;
  try {
    activePlan = readCache<TrainingPlan>("activeTrainingPlan");
  } catch {
    // Cache cleanup remains best effort after a successful server delete.
  }

  if (!activePlan) {
    try {
      removeCache("trainingPlan");
    } catch {
      // Cache cleanup remains best effort after a successful server delete.
    }
    return;
  }

  if (!activePlan.ownerUserId) return;

  try {
    writeCache("activeTrainingPlan", { ...activePlan, days: clearDays(activePlan.days) });
  } catch {
    // Cache cleanup remains best effort after a successful server delete.
  }

  try {
    const days = readCache<TrainingDay[]>("trainingPlan");
    if (days) writeCache("trainingPlan", clearDays(days));
  } catch {
    // Cache cleanup remains best effort after a successful server delete.
  }
}

export async function createCardioLog(input: CardioLogInput) {
  const result = await request<{ cardioLog: CardioLog }>("/cardio-logs", {
    method: "POST",
    body: JSON.stringify(input)
  });
  cacheCardioLog(result.cardioLog);
  return result;
}

export async function fetchCardioLog(id: string) {
  return request<{ cardioLog: CardioLog }>(`/cardio-logs/${id}`).then((result) => result.cardioLog);
}

export async function updateCardioLog(id: string, input: Partial<CardioLogInput>) {
  const result = await request<{ cardioLog: CardioLog }>(`/cardio-logs/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
  cacheCardioLog(result.cardioLog);
  return result;
}

export async function deleteCardioLog(id: string) {
  const result = await request<{ ok: true }>(`/cardio-logs/${id}`, { method: "DELETE" });
  try {
    const cached = readCache<CardioLog[]>("cardioLogs");
    if (cached) writeCache("cardioLogs", cached.filter((entry) => entry.id !== id));
  } catch {
    // A successful server write must not fail just because local storage is unavailable.
  }
  return result;
}

export async function createWorkoutLog(input: WorkoutLogInput) {
  const result = await request<{ workoutLog: WorkoutLog }>("/workout-logs", {
    method: "POST",
    body: JSON.stringify(input)
  });
  cacheWorkoutLog(result.workoutLog);
  return result;
}

export async function deleteWorkoutHistory() {
  const result = await request<{ ok: true }>("/workout-logs", {
    method: "DELETE",
    body: JSON.stringify({ confirm: "DELETE_HISTORY" })
  });
  for (const key of ["workoutLogs", "cardioLogs"]) {
    try {
      writeCache(key, []);
    } catch {
      // A successful server delete must not fail just because local storage is unavailable.
    }
  }
  clearCachedTrainingPresets();
  return result;
}

export async function fetchWorkoutLog(id: string) {
  return request<{ workoutLog: WorkoutLog }>(`/workout-logs/${id}`).then((result) => result.workoutLog);
}

export async function updateWorkoutLog(id: string, input: Omit<WorkoutLogInput, "activeWorkoutId" | "workoutDayId">) {
  const result = await request<{ workoutLog: WorkoutLog }>(`/workout-logs/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
  cacheWorkoutLog(result.workoutLog);
  return result;
}

export async function deleteWorkoutLog(id: string) {
  const result = await request<{ ok: true }>(`/workout-logs/${id}`, { method: "DELETE" });
  try {
    const cached = readCache<WorkoutLog[]>("workoutLogs");
    if (cached) writeCache("workoutLogs", cached.filter((entry) => entry.id !== id));
  } catch {
    // A successful server write must not fail just because local storage is unavailable.
  }
  return result;
}

export async function duplicateWorkoutLog(id: string) {
  return request<{ activeWorkoutId: string }>(`/workout-logs/${id}/duplicate`, { method: "POST" });
}

export async function fetchActiveWorkout() {
  return request<{ activeWorkout: ActiveWorkout | null }>("/active-workout");
}

export async function startActiveWorkout(trainingDayId: string, scheduledForDate: string | null = null) {
  return request<{ activeWorkout: ActiveWorkout }>("/active-workout/start", {
    method: "POST",
    body: JSON.stringify({ trainingDayId, scheduledForDate })
  });
}

export async function updateActiveWorkout(input: {
  expectedRevision?: number;
  notes?: string | null;
  draft?: ActiveWorkoutDraft;
  restTimer?: ActiveWorkoutRestTimer | null;
}) {
  return request<{ activeWorkout: ActiveWorkout }>("/active-workout", {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function deleteActiveWorkout() {
  return request<{ ok: true }>("/active-workout", {
    method: "DELETE"
  });
}

export async function fetchPushPublicKey() {
  return request<{ publicKey: string }>("/push/public-key").then((result) => result.publicKey);
}

export async function savePushSubscription(subscription: PushSubscriptionJSON) {
  return request<{ ok: true }>("/push/subscriptions", {
    method: "POST",
    body: JSON.stringify(subscription)
  });
}

function restNotificationPayload(activeWorkoutId: string, timer: ActiveWorkoutRestTimer) {
  return {
    activeWorkoutId,
    setKey: timer.setKey,
    label: timer.label,
    startedAt: timer.startedAt,
    endsAt: timer.endsAt
  };
}

export async function scheduleRestNotification(activeWorkoutId: string, timer: ActiveWorkoutRestTimer) {
  return request<{ ok: true }>("/push/rest-notifications", {
    method: "PUT",
    body: JSON.stringify(restNotificationPayload(activeWorkoutId, timer))
  });
}

export async function cancelRestNotification(activeWorkoutId: string, timer: ActiveWorkoutRestTimer) {
  return request<{ ok: true }>("/push/rest-notifications", {
    method: "DELETE",
    body: JSON.stringify(restNotificationPayload(activeWorkoutId, timer))
  });
}

export type ExercisePayload = {
  name: string;
  warmupSets: number;
  warmupReps: number;
  workingSets: number;
  repMin: number;
  repMax: number;
};

export async function updateExercise(exerciseId: string, input: Partial<ExercisePayload>) {
  return request(`/training-plan/exercises/${exerciseId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function addExercise(dayId: string, input: ExercisePayload) {
  return request(`/training-plan/days/${dayId}/exercises`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function deleteExercise(exerciseId: string) {
  return request(`/training-plan/exercises/${exerciseId}`, {
    method: "DELETE"
  });
}

export async function duplicateExercise(exerciseId: string) {
  return request(`/training-plan/exercises/${exerciseId}/duplicate`, { method: "POST" });
}

export async function reorderExercises(dayId: string, exerciseIds: string[]) {
  return request<{ ok: true }>(`/training-plan/days/${dayId}/exercises/reorder`, {
    method: "PUT",
    body: JSON.stringify({ exerciseIds })
  });
}

export async function fetchCurrentOccupancy() {
  return request<GymOccupancyCurrent>("/occupancy/current");
}

export async function fetchOccupancyStatistics(days = 56, bucketMinutes = 60) {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), bucketMinutes: String(bucketMinutes) });
  return request<GymOccupancyStatistics>(`/occupancy/statistics?${params}`);
}

export async function fetchTrainingSchedule(weekStart: string) {
  return request<TrainingScheduleWeek>(`/training-schedule/week?${new URLSearchParams({ weekStart })}`);
}

export async function skipScheduledTraining(date: string, trainingDayId: string) {
  return request(`/training-schedule/skips/${date}`, {
    method: "PUT",
    body: JSON.stringify({ trainingDayId })
  });
}

export async function unskipScheduledTraining(date: string) {
  return request<{ ok: true }>(`/training-schedule/skips/${date}`, { method: "DELETE" });
}

export async function fetchExerciseProgress(range: ProgressRange) {
  return request<ExerciseProgressResponse>(`/progress/exercises?${new URLSearchParams({ range })}`);
}

export async function fetchTrainingDayProgression(trainingDayId: string) {
  return request<{ recommendations: ExerciseProgression[] }>(`/progression/training-days/${trainingDayId}`);
}

export type AdminUser = {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  createdAt: string;
  activeTrainingPlanId: string | null;
  trainingPlanCount: number;
  workoutLogCount: number;
  cardioLogCount: number;
};

export async function fetchAdminUsers() {
  return request<{ users: AdminUser[]; nextCursor: string | null }>("/admin/users");
}

export async function fetchAdminUserPlans(userId: string) {
  return request<{ plans: TrainingPlan[] }>(`/admin/users/${userId}/training-plans`);
}

export async function fetchAdminUserLogs(userId: string) {
  return request<{ workoutLogs: WorkoutLog[]; cardioLogs: CardioLog[] }>(`/admin/users/${userId}/workout-logs`);
}

export async function deleteAdminUserHistory(userId: string) {
  return request<{ ok: true }>(`/admin/users/${userId}/workout-logs`, {
    method: "DELETE",
    body: JSON.stringify({ confirm: "DELETE_HISTORY" })
  });
}

export async function deleteAdminUserPlan(userId: string, planId: string) {
  return request<{ ok: true }>(`/admin/users/${userId}/training-plans/${planId}`, {
    method: "DELETE"
  });
}

export async function updateAdminUserRole(userId: string, role: "USER" | "ADMIN") {
  return request<{ user: AdminUser }>(`/admin/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ role })
  });
}
