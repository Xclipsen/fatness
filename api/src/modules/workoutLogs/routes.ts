import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const setSchema = z.object({
  setType: z.enum(["warmup", "working"]),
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
});

const createWorkoutLogSchema = z.object({
  workoutDayId: z.string().uuid(),
  performedAt: z.string().datetime(),
  durationMinutes: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  exerciseLogs: z.array(exerciseLogSchema)
});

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

    const activeWorkout = await prisma.activeWorkout.findUnique({ where: { userId: user.sub } });
    if (activeWorkout && activeWorkout.trainingDayId !== parsed.data.workoutDayId) {
      return sendError(reply, 409, "Dieses Training passt nicht zum laufenden Training");
    }

    const log = await prisma.$transaction(async (tx) => {
      const created = await tx.workoutLog.create({
        data: {
          userId: user.sub,
          trainingDayId: parsed.data.workoutDayId,
          performedAt: new Date(parsed.data.performedAt),
          durationMinutes: parsed.data.durationMinutes ?? null,
          notes: parsed.data.notes ?? null,
          exerciseLogs: parsed.data.exerciseLogs.length > 0 ? {
            create: parsed.data.exerciseLogs.map((exerciseLog, exerciseIndex) => {
              const plannedExercise = trainingDay.exercises[exerciseIndex];
              return {
                exerciseId: exerciseLog.exerciseId ?? null,
                substitutionName: exerciseLog.substitutionName ?? plannedExercise?.name ?? null,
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
              };
            })
          } : undefined
        },
        include: {
          trainingDay: { include: { exercises: { orderBy: { sortOrder: "asc" } } } },
          exerciseLogs: {
            orderBy: { sortOrder: "asc" },
            include: { exercise: true, sets: { orderBy: { setNumber: "asc" } } }
          }
        }
      });

      for (const exerciseLog of parsed.data.exerciseLogs) {
        if (!exerciseLog.exerciseId) continue;
        for (const set of exerciseLog.sets) {
          await tx.exerciseSetPreset.upsert({
            where: {
              exerciseId_setType_setNumber: {
                exerciseId: exerciseLog.exerciseId,
                setType: set.setType,
                setNumber: set.setNumber
              }
            },
            create: {
              exerciseId: exerciseLog.exerciseId,
              setType: set.setType,
              setNumber: set.setNumber,
              weightKg: set.weightKg ?? null,
              reps: set.reps ?? null,
              rir: set.rir ?? null,
              updatedFromWorkoutLogId: created.id
            },
            update: {
              weightKg: set.weightKg ?? null,
              reps: set.reps ?? null,
              rir: set.rir ?? null,
              updatedFromWorkoutLogId: created.id
            }
          });
        }
      }

      await tx.activeWorkout.deleteMany({ where: { userId: user.sub } });
      return created;
    });

    return reply.status(201).send({ workoutLog: log });
  });

  app.get("/workout-logs", async (request) => {
    const user = request.user as { sub: string };
    const logs = await prisma.workoutLog.findMany({
      where: { userId: user.sub },
      orderBy: { performedAt: "desc" },
      include: {
        trainingDay: { include: { exercises: { orderBy: { sortOrder: "asc" } } } },
        exerciseLogs: {
          orderBy: { sortOrder: "asc" },
          include: { exercise: true, sets: { orderBy: [{ setType: "asc" }, { setNumber: "asc" }] } }
        }
      }
    });
    return { workoutLogs: logs };
  });

  app.delete("/workout-logs", async (request, reply) => {
    const user = request.user as { sub: string };
    const body = request.body as { confirm?: string } | null;
    if (body?.confirm !== "DELETE_HISTORY") return sendError(reply, 400, "Bestätigung fehlt");
    await prisma.workoutLog.deleteMany({ where: { userId: user.sub } });
    return { ok: true };
  });

  app.get("/workout-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const log = await prisma.workoutLog.findFirst({
      where: { id, userId: user.sub },
      include: {
        trainingDay: { include: { exercises: { orderBy: { sortOrder: "asc" } } } },
        exerciseLogs: {
          orderBy: { sortOrder: "asc" },
          include: { exercise: true, sets: { orderBy: [{ setType: "asc" }, { setNumber: "asc" }] } }
        }
      }
    });
    if (!log) return sendError(reply, 404, "Trainingseintrag nicht gefunden");
    return { workoutLog: log };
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
