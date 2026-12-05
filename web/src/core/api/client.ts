import { clearSession, getToken, saveSession, type User } from "../auth/session";
import { readCache, writeCache } from "../cache/cache";
import type {
  ActiveWorkout,
  ActiveWorkoutDraft,
  ActiveWorkoutRestTimer,
  BodyWeightLog,
  FoodAnalysisItem,
  FoodAnalysisResult,
  FoodItem,
  Gym,
  MealLog,
  MealType,
  NutritionProfile,
  NutritionSummary,
  ParsedTextFoodItem,
  Recipe,
  TrainingDay,
  TrainingPlan,
  WaterLog,
  WeeklyNutritionAnalysis,
  WorkoutLog,
  WorkoutLogInput
} from "../models/types";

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

export type SplitPreference = "AUTO" | "FULL_BODY" | "UPPER_LOWER" | "PPL";

export async function login(identifier: string, password: string) {
  const result = await request<{ accessToken: string; user: User }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password })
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

export async function completeOnboarding(input: { username: string; trainingDaysPerWeek: number; splitPreference: SplitPreference }) {
  const result = await request<{ accessToken: string; user: User; plan: TrainingPlan }>("/auth/onboarding", {
    method: "POST",
    body: JSON.stringify(input)
  });
  saveSession(result.accessToken, result.user);
  return result;
}

export async function updateProfile(input: { username?: string }) {
  const result = await request<{ accessToken: string; user: User }>("/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(input)
  });
  saveSession(result.accessToken, result.user);
  return result.user;
}

export async function fetchTrainingPlan() {
  const activeGymId = readCache<string>("activeGymId");
  try {
    const result = await request<{ plan: TrainingPlan; days: TrainingDay[] }>("/training-plan");
    writeCache("activeTrainingPlan", result.plan);
    if (activeGymId) writeCache(`trainingPlan:${activeGymId}`, result.days);
    return result.days;
  } catch (error) {
    const cached = activeGymId ? readCache<TrainingDay[]>(`trainingPlan:${activeGymId}`) : null;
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
  const activeGymId = readCache<string>("activeGymId");
  try {
    const result = await request<{ workoutLogs: WorkoutLog[] }>("/workout-logs");
    if (activeGymId) writeCache(`workoutLogs:${activeGymId}`, result.workoutLogs);
    return result.workoutLogs;
  } catch (error) {
    const cached = activeGymId ? readCache<WorkoutLog[]>(`workoutLogs:${activeGymId}`) : null;
    if (cached) return cached;
    throw error;
  }
}

export async function fetchWorkoutSequenceLogs() {
  try {
    const result = await request<{ workoutLogs: WorkoutLog[] }>("/workout-logs/sequence");
    writeCache("workoutSequenceLogs", result.workoutLogs);
    return result.workoutLogs;
  } catch (error) {
    const cached = readCache<WorkoutLog[]>("workoutSequenceLogs");
    if (cached) return cached;
    throw error;
  }
}

export async function fetchGyms() {
  const result = await request<{ activeGymId: string; gyms: Gym[] }>("/gyms");
  writeCache("activeGymId", result.activeGymId);
  writeCache("gyms", result.gyms);
  return result;
}

export async function createGym(input: { name: string; copyStartValuesFromGymId?: string | null }) {
  return request<{ gym: Gym }>("/gyms", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateGym(gymId: string, input: { name: string }) {
  return request<{ gym: Gym }>(`/gyms/${gymId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function activateGym(gymId: string) {
  const result = await request<{ activeGymId: string; gym: Gym }>(`/gyms/${gymId}/activate`, {
    method: "POST"
  });
  writeCache("activeGymId", result.activeGymId);
  return result;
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
  username: string | null;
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

export type AdminAiUsageRange = "7d" | "30d" | "90d" | "all";

export type AdminAiUsageSummary = {
  range: AdminAiUsageRange;
  totals: {
    requestCount: number;
    successfulRequestCount: number;
    failedRequestCount: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
    averageTotalTokensPerRequest: number;
    averageCostUsdPerRequest: number;
  };
  byRequestType: {
    requestType: "FOOD_PHOTO_ANALYSIS" | "FOOD_TEXT_ESTIMATE" | "NUTRITION_GOAL_SETUP";
    requestCount: number;
    totalTokens: number;
    costUsd: number;
    averageTotalTokensPerRequest: number;
    averageCostUsdPerRequest: number;
  }[];
  byModel: {
    model: string;
    requestCount: number;
    totalTokens: number;
    costUsd: number;
  }[];
  topUsers: {
    userId: string | null;
    email: string | null;
    username: string | null;
    requestCount: number;
    totalTokens: number;
    costUsd: number;
  }[];
  recentRequests: {
    id: string;
    createdAt: string;
    userId: string | null;
    email: string | null;
    requestType: string;
    model: string;
    status: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number | null;
    errorMessage: string | null;
  }[];
};

export async function fetchAdminAiUsage(range: AdminAiUsageRange, userId?: string) {
  const params = new URLSearchParams({ range });
  if (userId) params.set("userId", userId);
  return request<AdminAiUsageSummary>(`/admin/ai-usage?${params.toString()}`);
}

export type FoodItemInput = {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number | null;
  sugarPer100g?: number | null;
  saltPer100g?: number | null;
};

export type NutritionGoalSetupInput = {
  age: number;
  gender: "male" | "female" | "diverse";
  heightCm: number;
  weightKg: number;
  activityLevel: "low" | "moderate" | "high" | "athlete";
  trainingFrequency: number;
  goalType: "Cut" | "Maintain" | "Lean Bulk" | "Bulk";
  targetWeightKg?: number | null;
  timeframeWeeks?: number | null;
};

export type NutritionGoalRecommendation = {
  maintenanceCalories?: number | null;
  dailyCaloriesTarget: number;
  proteinGramsTarget: number;
  carbsGramsTarget: number;
  fatGramsTarget: number;
  fiberGramsTarget: number;
  goalType: "Cut" | "Maintain" | "Lean Bulk" | "Bulk";
  explanation: string;
  source: "AI" | "FALLBACK" | "CUSTOM";
  confidence?: "HIGH" | "MEDIUM" | "LOW" | null;
};

export async function generateNutritionGoalRecommendation(input: NutritionGoalSetupInput) {
  return request<{ recommendation: NutritionGoalRecommendation }>("/nutrition/goals/ai-recommendation", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export type MealLogInput = {
  loggedAt: string;
  mealType: MealType;
  notes?: string | null;
  items: {
    foodItemId?: string | null;
    recipeId?: string | null;
    displayName?: string;
    amountGrams: number;
    calories?: number;
    proteinGrams?: number;
    carbsGrams?: number;
    fatGrams?: number;
    fiberGrams?: number;
    source?: "MANUAL" | "BARCODE" | "AI_PHOTO" | "RECIPE";
    confidence?: number | null;
  }[];
};

export type NutritionProfileInput = {
  dailyCaloriesTarget: number;
  proteinGramsTarget: number;
  carbsGramsTarget: number;
  fatGramsTarget: number;
  fiberGramsTarget: number;
  waterMlTarget?: number;
  goalType?: "Cut" | "Maintain" | "Lean Bulk" | "Bulk" | "Custom";
  isAiOptimized?: boolean;
  bodyWeightGoalKg?: number | null;
  targetTimeframeWeeks?: number | null;
};

export type RecipeInput = {
  name: string;
  servings: number;
  notes?: string | null;
  ingredients: {
    foodItemId: string;
    amountGrams: number;
  }[];
};

export async function fetchNutritionSummary(date: string) {
  return request<NutritionSummary>(`/nutrition/summary?date=${encodeURIComponent(date)}`);
}

export async function fetchWeeklyNutritionAnalysis(date: string) {
  return request<WeeklyNutritionAnalysis>(`/nutrition/weekly?date=${encodeURIComponent(date)}`);
}

export async function fetchNutritionProfile() {
  return request<{ profile: NutritionProfile }>("/nutrition/profile");
}

export async function updateNutritionProfile(input: NutritionProfileInput) {
  return request<{ profile: NutritionProfile }>("/nutrition/profile", {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function applyNutritionGoals(input: {
  onboarding: NutritionGoalSetupInput;
  recommendation: NutritionGoalRecommendation;
  isAiOptimized: boolean;
}) {
  return request<{ profile: NutritionProfile }>("/nutrition/goals/apply", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function searchFoodItems(query: string) {
  return request<{ foodItems: FoodItem[] }>(`/nutrition/food-items?query=${encodeURIComponent(query)}`);
}

export async function createFoodItem(input: FoodItemInput) {
  return request<{ foodItem: FoodItem }>("/nutrition/food-items", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function estimateFoodItem(query: string) {
  return request<{ foodItem: FoodItem; estimate: { confidence: number | null; note: string; model: string; cached: boolean } }>("/nutrition/food-items/estimate", {
    method: "POST",
    body: JSON.stringify({ query })
  });
}

export async function parseNutritionText(text: string) {
  return request<{ items: ParsedTextFoodItem[] }>("/nutrition/text-parse", {
    method: "POST",
    body: JSON.stringify({ text })
  });
}

export async function fetchBarcodeFood(barcode: string) {
  return request<{ foodItem: FoodItem; cached: boolean }>(`/nutrition/barcode/${encodeURIComponent(barcode)}`);
}

export async function fetchRecipes() {
  return request<{ recipes: Recipe[] }>("/nutrition/recipes");
}

export async function createRecipe(input: RecipeInput) {
  return request<{ recipe: Recipe }>("/nutrition/recipes", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function deleteRecipe(recipeId: string) {
  return request<{ ok: true }>(`/nutrition/recipes/${recipeId}`, {
    method: "DELETE"
  });
}

export async function createMealLog(input: MealLogInput) {
  return request<{ mealLog: MealLog }>("/nutrition/meal-logs", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function deleteMealLog(mealLogId: string) {
  return request<{ ok: true }>(`/nutrition/meal-logs/${mealLogId}`, {
    method: "DELETE"
  });
}

export async function createWaterLog(input: { loggedAt: string; amountMl: number }) {
  return request<{ waterLog: WaterLog }>("/nutrition/water-logs", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function deleteWaterLog(waterLogId: string) {
  return request<{ ok: true }>(`/nutrition/water-logs/${waterLogId}`, {
    method: "DELETE"
  });
}

export async function createBodyWeightLog(input: { loggedAt: string; weightKg: number; notes?: string | null }) {
  return request<{ bodyWeightLog: BodyWeightLog }>("/nutrition/body-weight-logs", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function analyzeNutritionPhoto(imageDataUrl: string, mealType: MealType) {
  return request<{ analysisId: string; result: FoodAnalysisResult }>("/nutrition/analyze-photo", {
    method: "POST",
    body: JSON.stringify({ imageDataUrl, mealType })
  });
}

export async function confirmNutritionAnalysis(analysisId: string, input: {
  loggedAt?: string;
  mealType: MealType;
  notes?: string | null;
  items: FoodAnalysisItem[];
}) {
  return request<{ mealLog: MealLog }>(`/nutrition/analyses/${analysisId}/confirm`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function discardNutritionAnalysis(analysisId: string) {
  return request<{ ok: true }>(`/nutrition/analyses/${analysisId}/discard`, {
    method: "POST"
  });
}
