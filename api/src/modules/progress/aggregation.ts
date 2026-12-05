export type ProgressRange = "4w" | "12w" | "26w" | "all";

type ProgressSet = {
  setType: string;
  weightKg: unknown;
  reps: number | null;
};

type ProgressExerciseLog = {
  substitutionName: string | null;
  exercise: { name: string } | null;
  sets: ProgressSet[];
};

export type ProgressWorkout = {
  id: string;
  performedAt: Date;
  exerciseLogs: ProgressExerciseLog[];
};

export function normalizeExerciseName(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("de-DE");
}

export function rangeStart(range: ProgressRange, now = new Date()) {
  if (range === "all") return null;
  const weeks = { "4w": 4, "12w": 12, "26w": 26 }[range];
  return new Date(now.getTime() - weeks * 7 * 86_400_000);
}

function roundMetric(value: number) {
  return Math.round(value * 10) / 10;
}

export function aggregateExerciseProgress(logs: ProgressWorkout[], from: Date | null) {
  const exercises = new Map<string, {
    key: string;
    name: string;
    lastPerformedAt: string;
    points: Array<{
      workoutLogId: string;
      performedAt: string;
      maxWeightKg: number | null;
      volumeKg: number;
      estimatedOneRepMaxKg: number | null;
    }>;
  }>();

  for (const log of [...logs].sort((left, right) => right.performedAt.getTime() - left.performedAt.getTime())) {
    const workoutGroups = new Map<string, { name: string; maxWeightKg: number | null; volumeKg: number; estimatedOneRepMaxKg: number | null }>();
    for (const exerciseLog of log.exerciseLogs) {
      const name = exerciseLog.substitutionName ?? exerciseLog.exercise?.name;
      if (!name) continue;
      const key = normalizeExerciseName(name);
      if (!key) continue;
      const group = workoutGroups.get(key) ?? { name: name.trim(), maxWeightKg: null, volumeKg: 0, estimatedOneRepMaxKg: null };
      for (const set of exerciseLog.sets) {
        if (set.setType !== "working") continue;
        const weight = set.weightKg == null ? null : Number(set.weightKg);
        if (weight == null || !Number.isFinite(weight) || weight <= 0) continue;
        group.maxWeightKg = group.maxWeightKg == null ? weight : Math.max(group.maxWeightKg, weight);
        if (set.reps != null && set.reps > 0) {
          group.volumeKg += weight * set.reps;
          if (set.reps <= 30) {
            const estimate = weight * (1 + set.reps / 30);
            group.estimatedOneRepMaxKg = group.estimatedOneRepMaxKg == null
              ? estimate
              : Math.max(group.estimatedOneRepMaxKg, estimate);
          }
        }
      }
      if (group.maxWeightKg != null) workoutGroups.set(key, group);
    }

    for (const [key, workout] of workoutGroups) {
      let exercise = exercises.get(key);
      if (!exercise) {
        exercise = { key, name: workout.name, lastPerformedAt: log.performedAt.toISOString(), points: [] };
        exercises.set(key, exercise);
      }
      if (!from || log.performedAt >= from) {
        exercise.points.push({
          workoutLogId: log.id,
          performedAt: log.performedAt.toISOString(),
          maxWeightKg: workout.maxWeightKg == null ? null : roundMetric(workout.maxWeightKg),
          volumeKg: roundMetric(workout.volumeKg),
          estimatedOneRepMaxKg: workout.estimatedOneRepMaxKg == null ? null : roundMetric(workout.estimatedOneRepMaxKg)
        });
      }
    }
  }

  return [...exercises.values()]
    .map((exercise) => ({ ...exercise, points: exercise.points.sort((left, right) => left.performedAt.localeCompare(right.performedAt)) }))
    .sort((left, right) => right.lastPerformedAt.localeCompare(left.lastPerformedAt));
}
