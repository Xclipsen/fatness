import type { FastifyInstance } from "fastify";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { calculateProgression, progressionMessage } from "./progression.js";

export async function progressionRoutes(app: FastifyInstance) {
  app.get("/progression/exercises/:exerciseId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { exerciseId } = request.params as { exerciseId: string };

    const exercise = await prisma.exercise.findFirst({
      where: {
        id: exerciseId,
        trainingDay: {
          trainingPlan: {
            deletedAt: null,
            OR: [{ ownerUserId: user.sub }, { isTemplate: true }]
          }
        }
      }
    });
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
}
