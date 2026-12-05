export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
export type ExerciseCategory = "heavy" | "medium" | "isolation";

export type Gym = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type Exercise = {
  id?: string;
  name: string;
  warmup: { sets: number; reps: number; intensity: string };
  workingSets: number;
  repRange: { min: number; max: number };
  category: ExerciseCategory;
  sortOrder: number;
  setPresets?: ExerciseSetPreset[];
};

export type TrainingDay = {
  id?: string;
  trainingPlanId?: string;
  weekday: Weekday;
  title: string;
  focus: string;
  sortOrder: number;
  exercises: Exercise[];
};

export type TrainingPlan = {
  id: string;
  name: string;
  description: string | null;
  isTemplate: boolean;
  ownerUserId: string | null;
  deletedAt: string | null;
  days: TrainingDay[];
};

export type ExerciseSetPreset = {
  id: string;
  setType: "warmup" | "working";
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
};

export type SetLogInput = {
  setType: "warmup" | "working";
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
};

export type WorkoutLogInput = {
  workoutDayId: string;
  performedAt: string;
  durationMinutes: number | null;
  notes: string | null;
  cardioLogs?: CardioLogInput[];
  exerciseLogs: {
    exerciseId: string | null;
    substitutionName: string | null;
    notes: string | null;
    sets: SetLogInput[];
  }[];
};

export type CardioLogInput = {
  activityType: string;
  durationMinutes: number;
  notes: string | null;
};

export type ActiveWorkoutDraft = {
  sets: Record<string, SetLogInput>;
  completedSetKeys: string[];
  completedExerciseKeys: string[];
  cardioLogs?: CardioLogInput[];
};

export type ActiveWorkoutRestTimer = {
  setKey: string;
  label: string;
  durationSeconds: number;
  startedAt: string;
  endsAt: string;
  status: "running" | "finished" | "dismissed";
};

export type WorkoutLog = {
  id: string;
  gymId: string;
  gym?: Gym;
  performedAt: string;
  durationMinutes: number | null;
  notes: string | null;
  cardioLogs: {
    id: string;
    activityType: string;
    durationMinutes: number;
    notes: string | null;
    sortOrder: number;
  }[];
  trainingDay?: {
    id: string;
    trainingPlanId?: string;
    title: string;
    focus: string;
    sortOrder: number;
    exercises?: {
      id: string;
      name: string;
      sortOrder: number;
    }[];
  };
  exerciseLogs: {
    id: string;
    sortOrder: number;
    substitutionName: string | null;
    notes: string | null;
    exercise: { id?: string; name: string } | null;
    sets: SetLogInput[];
  }[];
};

export type ActiveWorkout = {
  id: string;
  userId: string;
  gymId: string;
  gym?: Gym;
  trainingDayId: string;
  startedAt: string;
  notes: string | null;
  draft: ActiveWorkoutDraft | null;
  restTimer: ActiveWorkoutRestTimer | null;
  updatedAt: string;
  trainingDay: {
    id: string;
    weekday: Weekday;
    title: string;
    focus: string;
    sortOrder: number;
    exercises: {
      id: string;
      trainingDayId: string;
      name: string;
      warmupSets: number;
      warmupReps: number;
      warmupIntensity: string;
      workingSets: number;
      repMin: number;
      repMax: number;
      category: ExerciseCategory;
      sortOrder: number;
      setPresets?: ExerciseSetPreset[];
    }[];
  };
};

export type MealType = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK" | "PRE_WORKOUT" | "POST_WORKOUT";
export type FoodItemSource = "MANUAL" | "OPEN_FOOD_FACTS" | "AI_ESTIMATE" | "SEED";
export type MealLogItemSource = "MANUAL" | "BARCODE" | "AI_PHOTO" | "RECIPE";

export type NutritionProfile = {
  id: string;
  userId: string;
  goalType: "Cut" | "Maintain" | "Lean Bulk" | "Bulk" | "Custom" | string;
  isAiOptimized: boolean;
  setupCompletedAt: string | null;
  maintenanceCalories: number | null;
  dailyCaloriesTarget: number;
  proteinGramsTarget: number;
  carbsGramsTarget: number;
  fatGramsTarget: number;
  fiberGramsTarget: number;
  waterMlTarget: number;
  bodyWeightGoalKg: number | null;
  targetTimeframeWeeks: number | null;
  onboardingData: unknown | null;
  lastAiRecommendation: unknown | null;
  aiExplanation: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FoodItem = {
  id: string;
  userId: string | null;
  name: string;
  brand: string | null;
  barcode: string | null;
  canonicalKey?: string | null;
  source: FoodItemSource;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  saltPer100g: number | null;
  createdAt: string;
  updatedAt: string;
};

export type Recipe = {
  id: string;
  userId: string;
  name: string;
  servings: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  ingredients: {
    id: string;
    recipeId: string;
    foodItemId: string;
    amountGrams: number;
    sortOrder: number;
    foodItem: FoodItem;
  }[];
  nutrition: {
    totals: NutritionTotals;
    perServing: NutritionTotals;
  };
};

export type MealLogItem = {
  id: string;
  mealLogId: string;
  foodItemId: string | null;
  recipeId: string | null;
  displayName: string;
  amountGrams: number;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  source: MealLogItemSource;
  confidence: number | null;
  sortOrder: number;
  foodItem: FoodItem | null;
};

export type MealLog = {
  id: string;
  userId: string;
  loggedAt: string;
  mealType: MealType;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  items: MealLogItem[];
};

export type NutritionTotals = {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
};

export type NutritionSummary = {
  profile: NutritionProfile;
  totals: NutritionTotals;
  remaining: NutritionTotals;
  mealLogs: MealLog[];
  waterLogs: WaterLog[];
  waterTotalMl: number;
  bodyWeightLogs: BodyWeightLog[];
  latestWeightKg: number | null;
};

export type WaterLog = {
  id: string;
  userId: string;
  loggedAt: string;
  amountMl: number;
  createdAt: string;
};

export type BodyWeightLog = {
  id: string;
  userId: string;
  loggedAt: string;
  weightKg: number;
  notes: string | null;
  createdAt: string;
};

export type WeeklyNutritionAnalysis = {
  averages: NutritionTotals;
  complianceScore: number;
  weightTrendKg: number | null;
  aiInsight: string;
  suggestedAdjustment: {
    calorieTarget: number;
    proteinGramsTarget: number;
    carbsGramsTarget: number;
    fatGramsTarget: number;
  };
};

export type ParsedTextFoodItem = {
  foodItem: FoodItem;
  displayName: string;
  amountGrams: number;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  confidence: number | null;
  cached: boolean;
};

export type FoodAnalysisItem = {
  name: string;
  estimatedAmountGrams: number;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  confidence: number;
  notes?: string;
};

export type FoodAnalysisResult = {
  items: FoodAnalysisItem[];
  mealName?: string;
  totalCalories: number;
  warnings: string[];
};
