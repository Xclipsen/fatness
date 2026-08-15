import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { aggregateExerciseProgress, rangeStart } from "./aggregation.js";

const querySchema = z.object({ range: z.enum(["4w", "12w", "26w", "all"]).default("12w") });

export async function progressRoutes(app: FastifyInstance) {
  app.get("/progress/exercises", { preHandler: authRequired }, async (request, reply) => {
    const parsed = querySchema.safeParse(request.query);
    if (!parsed.success) return reply.status(400).send({ error: { message: "Ungültiger Zeitraum" } });

    const user = request.user as { sub: string };
    const now = new Date();
    const from = rangeStart(parsed.data.range, now);
    const logs = await prisma.workoutLog.findMany({
      where: { userId: user.sub },
      orderBy: { performedAt: "desc" },
      select: {
        id: true,
        performedAt: true,
        exerciseLogs: {
          select: {
            substitutionName: true,
            exercise: { select: { name: true } },
            sets: {
              where: { setType: "working" },
              select: { setType: true, weightKg: true, reps: true }
            }
          }
        }
      }
    });

    return {
      range: parsed.data.range,
      from: from?.toISOString() ?? null,
      to: now.toISOString(),
      exercises: aggregateExerciseProgress(logs, from)
    };
  });
}
