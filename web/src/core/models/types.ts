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
  weekday: Weekday | null;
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

export type TrainingPlanImport = {
  version: 1;
  name: string;
  description?: string | null;
  days: {
    weekday?: Weekday | null;
    title: string;
    focus: string;
    exercises: {
      name: string;
      warmupSets?: number;
      warmupReps?: number;
      warmupIntensity?: string;
      workingSets: number;
      repMin: number;
      repMax: number;
      category?: ExerciseCategory;
    }[];
  }[];
};

export type ExerciseSetPreset = {
  id: string;
  setType: SetType;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
};

export type SetType = "warmup" | "working" | "drop" | "failure";

export type SetLogInput = {
  setType: SetType;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
};

export type WorkoutLogInput = {
  activeWorkoutId: string;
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

export type LegacyActiveWorkoutDraft = {
  sets: Record<string, SetLogInput>;
  completedSetKeys: string[];
  completedExerciseKeys: string[];
};

export type SessionSet = {
  sessionSetId: string;
  setType: SetType;
  setNumber: number;
  sortOrder: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  completedAt: string | null;
  status: "pending" | "completed" | "skipped";
};

export type SessionExercise = {
  sessionExerciseId: string;
  sourceExerciseId: string | null;
  replacedSourceExerciseId: string | null;
  name: string;
  sortOrder: number;
  status: "active" | "skipped";
  notes: string | null;
  target: { warmupSets: number; workingSets: number; repMin: number; repMax: number };
  sets: SessionSet[];
};

export type ActiveWorkoutDraft = {
  version: 2;
  lastActivityAt?: string;
  sessionExercises: SessionExercise[];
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
  scheduledForDate?: string | null;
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

export type CardioActivityType = "TREADMILL" | "ROWING" | "STEPPER" | "CYCLING";
export type CardioIntensityZone = 1 | 2 | 3 | 4 | 5;

export type CardioLogInput = {
  activityType: CardioActivityType;
  performedAt: string;
  durationMinutes: number;
  distanceKm: number | null;
  caloriesKcal: number | null;
  averageHeartRateBpm: number | null;
  intensityZone: CardioIntensityZone | null;
  notes: string | null;
};

export type CardioLog = CardioLogInput & {
  id: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
};

export type ActiveWorkout = {
  id: string;
  userId: string;
  trainingDayId: string;
  scheduledForDate: string | null;
  startedAt: string;
  notes: string | null;
  draft: ActiveWorkoutDraft | null;
  restTimer: ActiveWorkoutRestTimer | null;
  updatedAt: string;
  revision: number;
  trainingDay: {
    id: string;
    weekday: Weekday | null;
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

export type TrainingScheduleStatus = "rest" | "planned" | "active" | "completed" | "skipped";

export type TrainingScheduleSlot = {
  date: string;
  weekday: Weekday;
  trainingDay: TrainingDay | null;
  status: TrainingScheduleStatus;
  workoutLogId: string | null;
};

export type TrainingScheduleWeek = {
  weekStart: string;
  slots: TrainingScheduleSlot[];
};

export type ProgressRange = "4w" | "12w" | "26w" | "all";

export type ExerciseProgressPoint = {
  workoutLogId: string;
  performedAt: string;
  maxWeightKg: number | null;
  volumeKg: number;
  estimatedOneRepMaxKg: number | null;
};

export type ExerciseProgressResponse = {
  range: ProgressRange;
  from: string | null;
  to: string;
  exercises: Array<{
    key: string;
    name: string;
    lastPerformedAt: string;
    points: ExerciseProgressPoint[];
  }>;
};

export type ProgressionRecommendation = "increase_weight" | "same_weight" | "lower_weight" | "not_enough_data";

export type ExerciseProgression = {
  exerciseId: string;
  recommendation: ProgressionRecommendation;
  message: string;
  lastWorkingSets: Array<{ weightKg: number | null; reps: number }>;
};

export type OccupancyObservation = {
  id: string;
  visitorCount: number;
  observedAt: string;
  collectedAt: string;
};

export type GymOccupancyCurrent = {
  gym: { id: string; name: string; timezone: string };
  current: OccupancyObservation | null;
};

export type GymOccupancyStatistics = {
  gym: { id: string; name: string; timezone: string };
  from: string;
  to: string;
  observedHistory: OccupancyObservation[];
  historicalAggregate: {
    timezone: string;
    bucketMinutes: number;
    buckets: Array<{
      dayOfWeek: number;
      minuteOfDay: number;
      sampleCount: number;
      averageVisitors: number;
      minimumVisitors: number;
      maximumVisitors: number;
    }>;
  };
};
