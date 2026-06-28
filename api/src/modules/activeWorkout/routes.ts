import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const startSchema = z.object({
  trainingDayId: z.string().uuid()
});

const setSchema = z.object({
  setType: z.enum(["warmup", "working"]),
  setNumber: z.number().int().positive(),
  weightKg: z.number().nonnegative().nullable(),
  reps: z.number().int().positive().nullable(),
  rir: z.number().int().min(0).max(10).nullable()
});

const draftSchema = z.object({
  sets: z.record(setSchema),
  completedSetKeys: z.array(z.string()),
  completedExerciseKeys: z.array(z.string())
});

const restTimerSchema = z.object({
  setKey: z.string(),
  label: z.string(),
  durationSeconds: z.number().int().positive(),
  startedAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  status: z.enum(["running", "finished", "dismissed"])
});

const updateSchema = z.object({
  notes: z.string().nullable().optional(),
  draft: draftSchema.optional(),
  restTimer: restTimerSchema.nullable().optional()
});

const activeWorkoutInclude = {
  trainingDay: {
    include: {
      exercises: {
        orderBy: { sortOrder: "asc" as const },
        include: { setPresets: { orderBy: [{ setType: "asc" as const }, { setNumber: "asc" as const }] } }
      }
    }
  }
};

function mapActiveWorkout(activeWorkout: any) {
  if (!activeWorkout) return null;
  return {
    ...activeWorkout,
    trainingDay: {
      ...activeWorkout.trainingDay,
      exercises: activeWorkout.trainingDay.exercises.map((exercise: any) => ({
        ...exercise,
        setPresets: (exercise.setPresets ?? []).map((preset: any) => ({
          ...preset,
          weightKg: preset.weightKg === null || preset.weightKg === undefined ? null : Number(preset.weightKg)
        }))
      }))
    }
  };
}

export async function activeWorkoutRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/active-workout", async (request) => {
    const user = request.user as { sub: string };
    const activeWorkout = await prisma.activeWorkout.findUnique({
      where: { userId: user.sub },
      include: activeWorkoutInclude
    });
    return { activeWorkout: mapActiveWorkout(activeWorkout) };
  });

  app.post("/active-workout/start", async (request, reply) => {
    const parsed = startSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Training");

    const user = request.user as { sub: string };
    const existing = await prisma.activeWorkout.findUnique({
      where: { userId: user.sub },
      include: activeWorkoutInclude
    });
    if (existing) {
      return reply.status(409).send({
        error: {
          message: "Es läuft bereits ein Training.",
          code: "ACTIVE_WORKOUT_EXISTS"
        },
          activeWorkout: mapActiveWorkout(existing)
      });
    }

    const trainingDay = await prisma.trainingDay.findFirst({
      where: {
        id: parsed.data.trainingDayId,
        trainingPlan: {
          ownerUserId: user.sub,
          deletedAt: null,
          activeForUsers: { some: { id: user.sub } }
        }
      }
    });
    if (!trainingDay) return sendError(reply, 404, "Training nicht gefunden");

    const activeWorkout = await prisma.activeWorkout.create({
      data: {
        userId: user.sub,
        trainingDayId: parsed.data.trainingDayId,
        draft: {
          sets: {},
          completedSetKeys: [],
          completedExerciseKeys: []
        }
      },
      include: activeWorkoutInclude
    });

    return reply.status(201).send({ activeWorkout: mapActiveWorkout(activeWorkout) });
  });

  app.patch("/active-workout", async (request, reply) => {
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingsstand");

    const user = request.user as { sub: string };
    const existing = await prisma.activeWorkout.findUnique({ where: { userId: user.sub } });
    if (!existing) return sendError(reply, 404, "Kein aktives Training gefunden");

    const data: Prisma.ActiveWorkoutUpdateInput = {};
    if (Object.prototype.hasOwnProperty.call(parsed.data, "notes")) data.notes = parsed.data.notes ?? null;
    if (Object.prototype.hasOwnProperty.call(parsed.data, "draft")) data.draft = parsed.data.draft as Prisma.InputJsonValue;
    if (Object.prototype.hasOwnProperty.call(parsed.data, "restTimer")) {
      data.restTimer = parsed.data.restTimer === null ? Prisma.JsonNull : (parsed.data.restTimer as Prisma.InputJsonValue);
    }

    const activeWorkout = await prisma.activeWorkout.update({
      where: { userId: user.sub },
      data,
      include: activeWorkoutInclude
    });

    return { activeWorkout: mapActiveWorkout(activeWorkout) };
  });

  app.delete("/active-workout", async (request) => {
    const user = request.user as { sub: string };
    await prisma.activeWorkout.deleteMany({ where: { userId: user.sub } });
    return { ok: true };
  });
}
