import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { snapshotActiveWorkoutDraft } from "../activeWorkout/draft.js";
import { toDateKey } from "../trainingSchedule/date.js";
import { ensureActiveGym } from "../gyms/helper.js";

const setSchema = z.object({
  setType: z.enum(["warmup", "working", "drop", "failure"]),
  setNumber: z.number().int().positive(),
  weightKg: z.number().nonnegative().nullable().optional(),
  reps: z.number().int().positive().nullable().optional(),
  rir: z.number().int().min(0).max(10).nullable().optional()
});

const exerciseLogSchema = z.object({
  exerciseId: z.string().uuid().nullable().optional(),
  substitutionName: z.string().trim().min(1).nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  sets: z.array(setSchema).min(1)
}).superRefine((exerciseLog, context) => {
  if (!exerciseLog.exerciseId && !exerciseLog.substitutionName) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Übung fehlt" });
  }

  const setKeys = new Set<string>();
  exerciseLog.sets.forEach((set, index) => {
    const key = `${set.setType}:${set.setNumber}`;
    if (setKeys.has(key)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Satz ist doppelt", path: ["sets", index] });
    }
    setKeys.add(key);
  });
});

export const exerciseLogsSchema = z.array(exerciseLogSchema).superRefine((exerciseLogs, context) => {
  const exerciseIds = new Set<string>();
  exerciseLogs.forEach((exerciseLog, index) => {
    if (!exerciseLog.exerciseId) return;
    if (exerciseIds.has(exerciseLog.exerciseId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Übung ist doppelt", path: [index, "exerciseId"] });
    }
    exerciseIds.add(exerciseLog.exerciseId);
  });
});

const createWorkoutLogSchema = z.object({
  activeWorkoutId: z.string().uuid(),
  workoutDayId: z.string().uuid(),
  performedAt: z.string().datetime(),
  durationMinutes: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  exerciseLogs: exerciseLogsSchema
});

const updateWorkoutLogSchema = createWorkoutLogSchema
  .omit({ activeWorkoutId: true, workoutDayId: true })
  .partial()
  .refine((data) => Object.keys(data).length > 0);

type ExerciseLogInput = z.infer<typeof exerciseLogSchema>;
type PlannedExercise = {
  id: string;
  name: string;
  warmupSets: number;
  workingSets: number;
};

const workoutLogInclude = {
  trainingDay: { include: { exercises: { orderBy: { sortOrder: "asc" as const } } } },
  exerciseLogs: {
    orderBy: { sortOrder: "asc" as const },
    include: { exercise: true, sets: { orderBy: [{ setType: "asc" as const }, { setNumber: "asc" as const }] } }
  }
};

export function exerciseLogsBelongToDay(exerciseLogs: ExerciseLogInput[], plannedExercises: PlannedExercise[]) {
  const plannedExerciseIds = new Set(plannedExercises.map((exercise) => exercise.id));
  return exerciseLogs.every((exerciseLog) => !exerciseLog.exerciseId || plannedExerciseIds.has(exerciseLog.exerciseId));
}

export function isUsefulPlannedSet(exercise: PlannedExercise, set: z.infer<typeof setSchema>) {
  const isPlanned = set.setType === "warmup"
    ? set.setNumber <= exercise.warmupSets
    : set.setType === "working" && set.setNumber <= exercise.workingSets;
  return isPlanned && (set.weightKg != null || set.reps != null || set.rir != null);
}

export function mapWorkoutLogWeights<
  T extends { scheduledForDate?: unknown; exerciseLogs: Array<{ sets: Array<{ weightKg: unknown }> }> }
>(workoutLog: T) {
  return {
    ...workoutLog,
    scheduledForDate: workoutLog.scheduledForDate instanceof Date
      ? toDateKey(workoutLog.scheduledForDate)
      : workoutLog.scheduledForDate ?? null,
    exerciseLogs: workoutLog.exerciseLogs.map((exerciseLog) => ({
      ...exerciseLog,
      sets: exerciseLog.sets.map((set) => ({
        ...set,
        weightKg: set.weightKg == null ? null : Number(set.weightKg)
      }))
    }))
  };
}

export function createExerciseLogs(exerciseLogs: ExerciseLogInput[], plannedExercises: PlannedExercise[]) {
  const plannedById = new Map(plannedExercises.map((exercise) => [exercise.id, exercise]));
  return exerciseLogs.map((exerciseLog, exerciseIndex) => ({
    exerciseId: exerciseLog.exerciseId ?? null,
    substitutionName: exerciseLog.exerciseId
      ? plannedById.get(exerciseLog.exerciseId)?.name ?? null
      : exerciseLog.substitutionName ?? null,
    notes: exerciseLog.notes ?? null,
    sortOrder: exerciseIndex + 1,
    sets: {
      create: exerciseLog.sets.map((set) => ({
        setType: set.setType,
        setNumber: set.setNumber,
        weightKg: set.weightKg ?? null,
        reps: set.reps ?? null,
        rir: set.rir ?? null
      }))
    }
  }));
}

export async function deleteWorkoutHistory(userId: string) {
  return prisma.$transaction(async (tx) => {
    const activeWorkout = await tx.activeWorkout.findUnique({ where: { userId }, select: { id: true } });
    if (activeWorkout) return false;

    await tx.exerciseSetPreset.deleteMany({
      where: { exercise: { trainingDay: { trainingPlan: { ownerUserId: userId } } } }
    });
    await tx.trainingDaySkip.deleteMany({ where: { userId } });
    await tx.cardioLog.deleteMany({ where: { userId } });
    await tx.workoutLog.deleteMany({ where: { userId } });
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function workoutLogRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.post("/workout-logs", async (request, reply) => {
    const parsed = createWorkoutLogSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingseintrag");

    const user = request.user as { sub: string };
    const trainingDay = await prisma.trainingDay.findFirst({
      where: {
        id: parsed.data.workoutDayId,
        trainingPlan: {
          ownerUserId: user.sub,
          deletedAt: null,
          activeForUsers: { some: { id: user.sub } }
        }
      },
      include: { exercises: { orderBy: { sortOrder: "asc" } } }
    });
    if (!trainingDay) return sendError(reply, 404, "Training nicht gefunden");
    if (!exerciseLogsBelongToDay(parsed.data.exerciseLogs, trainingDay.exercises)) {
      return sendError(reply, 400, "Übung gehört nicht zu diesem Training");
    }

    const activeWorkout = await prisma.activeWorkout.findUnique({ where: { userId: user.sub } });
    if (!activeWorkout || activeWorkout.id !== parsed.data.activeWorkoutId) {
      return sendError(reply, 409, "Das laufende Training stimmt nicht mit der Anfrage überein", "ACTIVE_WORKOUT_CONFLICT");
    }
    if (activeWorkout.trainingDayId !== parsed.data.workoutDayId) {
      return sendError(reply, 409, "Dieses Training passt nicht zum laufenden Training");
    }

    const log = await prisma.$transaction(async (tx) => {
      const claimed = await tx.activeWorkout.deleteMany({
        where: {
          id: parsed.data.activeWorkoutId,
          userId: user.sub,
          trainingDayId: parsed.data.workoutDayId
        }
      });
      if (claimed.count !== 1) return null;

      const created = await tx.workoutLog.create({
        data: {
          userId: user.sub,
          gymId: activeWorkout.gymId,
          trainingDayId: parsed.data.workoutDayId,
          scheduledForDate: activeWorkout.scheduledForDate,
          performedAt: new Date(parsed.data.performedAt),
          durationMinutes: parsed.data.durationMinutes ?? null,
          notes: parsed.data.notes ?? null,
          exerciseLogs: parsed.data.exerciseLogs.length > 0
            ? { create: createExerciseLogs(parsed.data.exerciseLogs, trainingDay.exercises) }
            : undefined
        },
        include: workoutLogInclude
      });

      if (activeWorkout.scheduledForDate) {
        await tx.trainingDaySkip.deleteMany({
          where: { userId: user.sub, scheduledForDate: activeWorkout.scheduledForDate }
        });
      }

      for (const exerciseLog of parsed.data.exerciseLogs) {
        if (!exerciseLog.exerciseId) continue;
        const plannedExercise = trainingDay.exercises.find((exercise) => exercise.id === exerciseLog.exerciseId);
        if (!plannedExercise) continue;
        for (const set of exerciseLog.sets) {
          if (!isUsefulPlannedSet(plannedExercise, set)) continue;
          const presetValues = {
            ...(set.weightKg != null ? { weightKg: set.weightKg } : {}),
            ...(set.reps != null ? { reps: set.reps } : {}),
            ...(set.rir != null ? { rir: set.rir } : {})
          };
          await tx.exerciseSetPreset.upsert({
            where: {
              gymId_exerciseId_setType_setNumber: {
                gymId: activeWorkout.gymId,
                exerciseId: exerciseLog.exerciseId,
                setType: set.setType,
                setNumber: set.setNumber
              }
            },
            create: {
              exerciseId: exerciseLog.exerciseId,
              gymId: activeWorkout.gymId,
              setType: set.setType,
              setNumber: set.setNumber,
              ...presetValues,
              updatedFromWorkoutLogId: created.id
            },
            update: {
              ...presetValues,
              updatedFromWorkoutLogId: created.id
            }
          });
        }
      }

      return created;
    });

    if (!log) {
      return sendError(reply, 409, "Das laufende Training wurde bereits abgeschlossen", "ACTIVE_WORKOUT_CONFLICT");
    }

    return reply.status(201).send({ workoutLog: mapWorkoutLogWeights(log) });
  });

  app.get("/workout-logs", async (request) => {
    const user = request.user as { sub: string };
    const logs = await prisma.workoutLog.findMany({
      where: { userId: user.sub },
      orderBy: { performedAt: "desc" },
      include: workoutLogInclude
    });
    return { workoutLogs: logs.map(mapWorkoutLogWeights) };
  });

  app.delete("/workout-logs", async (request, reply) => {
    const user = request.user as { sub: string };
    const body = request.body as { confirm?: string } | null;
    if (body?.confirm !== "DELETE_HISTORY") return sendError(reply, 400, "Bestätigung fehlt");
    const deleted = await deleteWorkoutHistory(user.sub);
    if (!deleted) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training");
    return { ok: true };
  });

  app.get("/workout-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const log = await prisma.workoutLog.findFirst({
      where: { id, userId: user.sub },
      include: workoutLogInclude
    });
    if (!log) return sendError(reply, 404, "Trainingseintrag nicht gefunden");
    return { workoutLog: mapWorkoutLogWeights(log) };
  });

  app.patch("/workout-logs/:id", async (request, reply) => {
    const parsed = updateWorkoutLogSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingseintrag");

    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const existing = await prisma.workoutLog.findFirst({
      where: { id, userId: user.sub },
      include: { trainingDay: { include: { exercises: { orderBy: { sortOrder: "asc" } } } } }
    });
    if (!existing) return sendError(reply, 404, "Trainingseintrag nicht gefunden");
    if (parsed.data.exerciseLogs && !exerciseLogsBelongToDay(parsed.data.exerciseLogs, existing.trainingDay.exercises)) {
      return sendError(reply, 400, "Übung gehört nicht zu diesem Training");
    }

    const log = await prisma.$transaction(async (tx) => {
      if (parsed.data.exerciseLogs) {
        await tx.exerciseLog.deleteMany({ where: { workoutLogId: id } });
      }

      const data: Prisma.WorkoutLogUpdateInput = {};
      if (parsed.data.performedAt !== undefined) data.performedAt = new Date(parsed.data.performedAt);
      if (Object.prototype.hasOwnProperty.call(parsed.data, "durationMinutes")) {
        data.durationMinutes = parsed.data.durationMinutes ?? null;
      }
      if (Object.prototype.hasOwnProperty.call(parsed.data, "notes")) data.notes = parsed.data.notes ?? null;
      if (parsed.data.exerciseLogs) {
        data.exerciseLogs = { create: createExerciseLogs(parsed.data.exerciseLogs, existing.trainingDay.exercises) };
      }

      return tx.workoutLog.update({ where: { id }, data, include: workoutLogInclude });
    });

    return { workoutLog: mapWorkoutLogWeights(log) };
  });

  app.post("/workout-logs/:id/duplicate", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const existingActive = await prisma.activeWorkout.findUnique({ where: { userId: user.sub }, select: { id: true } });
    if (existingActive) return sendError(reply, 409, "Es läuft bereits ein Training", "ACTIVE_WORKOUT_EXISTS");

    const [userRecord, source] = await Promise.all([
      prisma.user.findUnique({ where: { id: user.sub }, select: { activeTrainingPlanId: true } }),
      prisma.workoutLog.findFirst({ where: { id, userId: user.sub }, include: workoutLogInclude })
    ]);
    if (!source) return sendError(reply, 404, "Trainingseintrag nicht gefunden");
    if (!userRecord?.activeTrainingPlanId || source.trainingDay.trainingPlanId !== userRecord.activeTrainingPlanId) {
      return sendError(reply, 409, "Aktiviere zuerst den zugehörigen Trainingsplan", "TRAINING_PLAN_CONFLICT");
    }

    const draft = snapshotActiveWorkoutDraft(source.trainingDay);
    for (const sessionExercise of draft.sessionExercises) {
      const historicalExercise = source.exerciseLogs.find((entry) =>
        entry.exerciseId === sessionExercise.sourceExerciseId ||
        (entry.substitutionName ?? entry.exercise?.name)?.trim().toLocaleLowerCase("de-DE") === sessionExercise.name.trim().toLocaleLowerCase("de-DE")
      );
      if (!historicalExercise) continue;
      for (const sessionSet of sessionExercise.sets) {
        const historicalSet = historicalExercise.sets.find((entry) =>
          entry.setType === sessionSet.setType && entry.setNumber === sessionSet.setNumber
        );
        if (!historicalSet) continue;
        sessionSet.weight = historicalSet.weightKg == null ? null : Number(historicalSet.weightKg);
        sessionSet.reps = historicalSet.reps;
        sessionSet.rir = historicalSet.rir;
      }
    }

    try {
      const activeGym = await ensureActiveGym(user.sub);
      const activeWorkout = await prisma.activeWorkout.create({
        data: {
          userId: user.sub,
          gymId: activeGym.id,
          trainingDayId: source.trainingDayId,
          notes: source.notes,
          draft: draft as Prisma.InputJsonValue
        },
        select: { id: true }
      });
      return reply.status(201).send({ activeWorkoutId: activeWorkout.id });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return sendError(reply, 409, "Es läuft bereits ein Training", "ACTIVE_WORKOUT_EXISTS");
      }
      throw error;
    }
  });

  app.delete("/workout-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const existing = await prisma.workoutLog.findFirst({ where: { id, userId: user.sub } });
    if (!existing) return sendError(reply, 404, "Trainingseintrag nicht gefunden");
    await prisma.workoutLog.delete({ where: { id } });
    return { ok: true };
  });
}
