import { clearSession, getToken, saveSession, type User } from "../auth/session";
import { readCache, writeCache } from "../cache/cache";
import type { ActiveWorkout, ActiveWorkoutDraft, ActiveWorkoutRestTimer, GymOccupancyCurrent, GymOccupancyStatistics, TrainingDay, TrainingPlan, WorkoutLog, WorkoutLogInput } from "../models/types";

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

export async function register(email: string, password: string) {
  const result = await request<{ accessToken: string; user: User }>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  saveSession(result.accessToken, result.user);
  return result.user;
}

export async function fetchTrainingPlan() {
  try {
    const result = await request<{ plan: TrainingPlan; days: TrainingDay[] }>("/training-plan");
    writeCache("activeTrainingPlan", result.plan);
    writeCache("trainingPlan", result.days);
    return result.days;
  } catch (error) {
    const cached = readCache<TrainingDay[]>("trainingPlan");
    if (cached) return cached;
    throw error;
  }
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

export async function addTrainingDay(planId: string, input: { title: string; focus: string }) {
  return request<{ day: TrainingDay }>(`/training-plans/${planId}/days`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateTrainingDay(dayId: string, input: { title?: string; focus?: string }) {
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
  try {
    const result = await request<{ workoutLogs: WorkoutLog[] }>("/workout-logs");
    writeCache("workoutLogs", result.workoutLogs);
    return result.workoutLogs;
  } catch (error) {
    const cached = readCache<WorkoutLog[]>("workoutLogs");
    if (cached) return cached;
    throw error;
  }
}

export async function createWorkoutLog(input: WorkoutLogInput) {
  return request<{ workoutLog: WorkoutLog }>("/workout-logs", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function deleteWorkoutHistory() {
  const result = await request<{ ok: true }>("/workout-logs", {
    method: "DELETE",
    body: JSON.stringify({ confirm: "DELETE_HISTORY" })
  });
  writeCache("workoutLogs", []);
  return result;
}

export async function fetchWorkoutLog(id: string) {
  return request<{ workoutLog: WorkoutLog }>(`/workout-logs/${id}`).then((result) => result.workoutLog);
}

export async function updateWorkoutLog(id: string, input: Omit<WorkoutLogInput, "activeWorkoutId" | "workoutDayId">) {
  return request<{ workoutLog: WorkoutLog }>(`/workout-logs/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function deleteWorkoutLog(id: string) {
  return request<{ ok: true }>(`/workout-logs/${id}`, { method: "DELETE" });
}

export async function duplicateWorkoutLog(id: string) {
  return request<{ activeWorkoutId: string }>(`/workout-logs/${id}/duplicate`, { method: "POST" });
}

export async function fetchActiveWorkout() {
  return request<{ activeWorkout: ActiveWorkout | null }>("/active-workout");
}

export async function startActiveWorkout(trainingDayId: string) {
  return request<{ activeWorkout: ActiveWorkout }>("/active-workout/start", {
    method: "POST",
    body: JSON.stringify({ trainingDayId })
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

export type AdminUser = {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  createdAt: string;
  activeTrainingPlanId: string | null;
  trainingPlanCount: number;
  workoutLogCount: number;
};

export async function fetchAdminUsers() {
  return request<{ users: AdminUser[]; nextCursor: string | null }>("/admin/users");
}

export async function fetchAdminUserPlans(userId: string) {
  return request<{ plans: TrainingPlan[] }>(`/admin/users/${userId}/training-plans`);
}

export async function fetchAdminUserLogs(userId: string) {
  return request<{ workoutLogs: WorkoutLog[] }>(`/admin/users/${userId}/workout-logs`);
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
