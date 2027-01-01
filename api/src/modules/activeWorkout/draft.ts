import { randomUUID } from "node:crypto";
import { z } from "zod";

const nullableSetValue = z.number().nonnegative().nullable();

export const sessionSetSchema = z.object({
  sessionSetId: z.string().uuid(),
  setType: z.enum(["warmup", "working", "drop", "failure"]),
  setNumber: z.number().int().positive(),
  sortOrder: z.number().int().nonnegative(),
  weight: nullableSetValue,
  reps: z.number().int().positive().nullable(),
  rir: z.number().int().min(0).max(10).nullable(),
  completedAt: z.string().datetime().nullable(),
  status: z.enum(["pending", "completed", "skipped"])
});

const sessionExerciseSchema = z.object({
  sessionExerciseId: z.string().uuid(),
  sourceExerciseId: z.string().uuid().nullable(),
  replacedSourceExerciseId: z.string().uuid().nullable(),
  name: z.string().trim().min(1),
  sortOrder: z.number().int().nonnegative(),
  status: z.enum(["active", "skipped"]),
  notes: z.string().nullable(),
  target: z.object({
    warmupSets: z.number().int().nonnegative(),
    workingSets: z.number().int().nonnegative(),
    repMin: z.number().int().positive(),
    repMax: z.number().int().positive()
  }),
  sets: z.array(sessionSetSchema)
});

export const activeWorkoutDraftV2Schema = z.object({
  version: z.literal(2),
  lastActivityAt: z.string().datetime().optional(),
  sessionExercises: z.array(sessionExerciseSchema)
}).superRefine((draft, context) => {
  const exerciseIds = new Set<string>();
  const setIds = new Set<string>();

  for (const exercise of draft.sessionExercises) {
    if (exerciseIds.has(exercise.sessionExerciseId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Doppelte Session-Übungs-ID" });
    }
    exerciseIds.add(exercise.sessionExerciseId);

    for (const set of exercise.sets) {
      if (setIds.has(set.sessionSetId)) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: "Doppelte Session-Satz-ID" });
      }
      setIds.add(set.sessionSetId);
    }
  }
});

export type ActiveWorkoutDraftV2 = z.infer<typeof activeWorkoutDraftV2Schema>;

export const legacySetSchema = z.object({
  setType: z.enum(["warmup", "working"]),
  setNumber: z.number().int().positive(),
  weightKg: z.number().nonnegative().nullable(),
  reps: z.number().int().positive().nullable(),
  rir: z.number().int().min(0).max(10).nullable()
});

export const legacyDraftSchema = z.object({
  sets: z.record(z.string(), legacySetSchema),
  completedSetKeys: z.array(z.string()),
  completedExerciseKeys: z.array(z.string())
});

export type LegacyActiveWorkoutDraft = z.infer<typeof legacyDraftSchema>;

export type PlannedExerciseSnapshot = {
  id: string;
  name: string;
  sortOrder: number;
  warmupSets: number;
  workingSets: number;
  repMin: number;
  repMax: number;
  setPresets?: Array<{
    setType: string;
    setNumber: number;
    weightKg: unknown;
    reps: number | null;
    rir: number | null;
  }>;
};

export type PlannedDaySnapshot = { exercises: PlannedExerciseSnapshot[] };

function numberOrNull(value: unknown) {
  return value === null || value === undefined ? null : Number(value);
}

export function snapshotActiveWorkoutDraft(
  day: PlannedDaySnapshot,
  createId: () => string = randomUUID
): ActiveWorkoutDraftV2 {
  return {
    version: 2,
    lastActivityAt: new Date().toISOString(),
    sessionExercises: day.exercises.map((exercise) => {
      let sortOrder = 0;
      const makeSets = (setType: "warmup" | "working", count: number) => Array.from({ length: count }, (_, index) => {
        const setNumber = index + 1;
        const preset = exercise.setPresets?.find((candidate) =>
          candidate.setType === setType && candidate.setNumber === setNumber
        );
        return {
          sessionSetId: createId(),
          setType,
          setNumber,
          sortOrder: sortOrder++,
          weight: numberOrNull(preset?.weightKg),
          reps: preset?.reps ?? null,
          rir: preset?.rir ?? null,
          completedAt: null,
          status: "pending" as const
        };
      });

      return {
        sessionExerciseId: createId(),
        sourceExerciseId: exercise.id,
        replacedSourceExerciseId: null,
        name: exercise.name,
        sortOrder: exercise.sortOrder,
        status: "active" as const,
        notes: null,
        target: {
          warmupSets: exercise.warmupSets,
          workingSets: exercise.workingSets,
          repMin: exercise.repMin,
          repMax: exercise.repMax
        },
        sets: [...makeSets("warmup", exercise.warmupSets), ...makeSets("working", exercise.workingSets)]
      };
    })
  };
}

export function upgradeLegacyActiveWorkoutDraft(
  day: PlannedDaySnapshot,
  draft: unknown,
  createId: () => string = randomUUID
): ActiveWorkoutDraftV2 {
  const snapshot = snapshotActiveWorkoutDraft(day, createId);
  const parsed = legacyDraftSchema.safeParse(draft);
  if (!parsed.success) return snapshot;

  const completedSetKeys = new Set(parsed.data.completedSetKeys);
  for (const [exerciseIndex, exercise] of snapshot.sessionExercises.entries()) {
    for (const set of exercise.sets) {
      const key = `${exerciseIndex}:${set.setType}:${set.setNumber}`;
      const legacySet = parsed.data.sets[key];
      if (legacySet) {
        set.weight = legacySet.weightKg;
        set.reps = legacySet.reps;
        set.rir = legacySet.rir;
      }
      if (completedSetKeys.has(key)) set.status = "completed";
    }
  }

  return snapshot;
}
