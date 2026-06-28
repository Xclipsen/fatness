export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
export type ExerciseCategory = "heavy" | "medium" | "isolation";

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
  exerciseLogs: {
    exerciseId: string | null;
    substitutionName: string | null;
    notes: string | null;
    sets: SetLogInput[];
  }[];
};

export type ActiveWorkoutDraft = {
  sets: Record<string, SetLogInput>;
  completedSetKeys: string[];
  completedExerciseKeys: string[];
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
  performedAt: string;
  durationMinutes: number | null;
  notes: string | null;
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
