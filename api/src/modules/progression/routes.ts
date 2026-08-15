import type { FastifyInstance } from "fastify";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { calculateProgression, progressionMessage } from "./progression.js";
import { normalizeExerciseName } from "../progress/aggregation.js";

export async function progressionRoutes(app: FastifyInstance) {
  app.get("/progression/exercises/:exerciseId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { exerciseId } = request.params as { exerciseId: string };

    const exercise = await prisma.exercise.findUnique({ where: { id: exerciseId } });
    if (!exercise) return sendError(reply, 404, "Übung nicht gefunden");

    const logs = await prisma.exerciseLog.findMany({
      where: {
        exerciseId,
        workoutLog: { userId: user.sub }
      },
      orderBy: { workoutLog: { performedAt: "desc" } },
      include: {
        sets: {
          where: { setType: "working", reps: { not: null } },
          orderBy: { setNumber: "asc" }
        }
      },
      take: 1
    });

    const reps = logs[0]?.sets.map((set) => set.reps ?? 0) ?? [];
    const recommendation = calculateProgression({
      workingSetTarget: exercise.workingSets,
      repMin: exercise.repMin,
      repMax: exercise.repMax,
      reps
    });

    return {
      exerciseId,
      lastWorkingSets: reps,
      repRangeMax: exercise.repMax,
      recommendation,
      message: progressionMessage(recommendation)
    };
  });

  app.get("/progression/training-days/:trainingDayId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { trainingDayId } = request.params as { trainingDayId: string };
    const trainingDay = await prisma.trainingDay.findFirst({
      where: {
        id: trainingDayId,
        trainingPlan: {
          ownerUserId: user.sub,
          deletedAt: null,
          activeForUsers: { some: { id: user.sub } }
        }
      },
      include: { exercises: { orderBy: { sortOrder: "asc" } } }
    });
    if (!trainingDay) return sendError(reply, 404, "Training nicht gefunden");

    const exerciseLogs = await prisma.exerciseLog.findMany({
      where: { workoutLog: { userId: user.sub } },
      orderBy: { workoutLog: { performedAt: "desc" } },
      select: {
        substitutionName: true,
        exercise: { select: { name: true } },
        sets: {
          where: { setType: "working", reps: { not: null } },
          orderBy: { setNumber: "asc" },
          select: { weightKg: true, reps: true }
        }
      }
    });

    const latestByName = new Map<string, (typeof exerciseLogs)[number]>();
    for (const exerciseLog of exerciseLogs) {
      const name = exerciseLog.substitutionName ?? exerciseLog.exercise?.name;
      if (!name) continue;
      const key = normalizeExerciseName(name);
      if (!latestByName.has(key)) latestByName.set(key, exerciseLog);
    }

    return {
      recommendations: trainingDay.exercises.map((exercise) => {
        const latest = latestByName.get(normalizeExerciseName(exercise.name));
        const lastWorkingSets = (latest?.sets ?? []).flatMap((set) => set.reps == null ? [] : [{
          weightKg: set.weightKg == null ? null : Number(set.weightKg),
          reps: set.reps
        }]);
        const recommendation = calculateProgression({
          workingSetTarget: exercise.workingSets,
          repMin: exercise.repMin,
          repMax: exercise.repMax,
          reps: lastWorkingSets.map((set) => set.reps)
        });
        return {
          exerciseId: exercise.id,
          recommendation,
          message: progressionMessage(recommendation),
          lastWorkingSets
        };
      })
    };
  });
}
