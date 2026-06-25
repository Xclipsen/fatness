import { getToken, saveSession, type User } from "../auth/session";
import { readCache, writeCache } from "../cache/cache";
import type { ActiveWorkout, ActiveWorkoutDraft, ActiveWorkoutRestTimer, TrainingDay, WorkoutLog, WorkoutLogInput } from "../models/types";

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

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
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 409 && body?.error?.code === "ACTIVE_WORKOUT_EXISTS" && body?.activeWorkout) {
      throw new ActiveWorkoutConflictError(body.error.message, body.activeWorkout);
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
    const result = await request<{ days: TrainingDay[] }>("/training-plan");
    writeCache("trainingPlan", result.days);
    return result.days;
  } catch (error) {
    const cached = readCache<TrainingDay[]>("trainingPlan");
    if (cached) return cached;
    throw error;
  }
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
