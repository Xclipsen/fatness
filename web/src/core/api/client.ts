import { clearSession, getToken, saveSession, type User } from "../auth/session";
import { readCache, writeCache } from "../cache/cache";
import type { ActiveWorkout, ActiveWorkoutDraft, ActiveWorkoutRestTimer, TrainingDay, TrainingPlan, WorkoutLog, WorkoutLogInput } from "../models/types";

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export class ActiveWorkoutConflictError extends Error {
  activeWorkout: ActiveWorkout;

  constructor(message: string, activeWorkout: ActiveWorkout) {
    super(message);
    this.name = "ActiveWorkoutConflictError";
    this.activeWorkout = activeWorkout;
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
    if (response.status === 401 && token && !path.startsWith("/auth/")) {
      clearSession();
      window.location.assign("/login");
    }
    throw new Error(body?.error?.message ?? "Anfrage fehlgeschlagen");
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
  return request<{ ok: true }>("/workout-logs", {
    method: "DELETE",
    body: JSON.stringify({ confirm: "DELETE_HISTORY" })
  });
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

export type ExercisePayload = {
  name: string;
  warmupSets: number;
  warmupReps: number;
  workingSets: number;
  repMin: number;
  repMax: number;
};

export async function updateExercise(exerciseId: string, input: ExercisePayload) {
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
