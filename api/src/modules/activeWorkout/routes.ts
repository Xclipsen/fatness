import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { ensureActiveGym } from "../gyms/helper.js";

const startSchema = z.object({
  trainingDayId: z.string().uuid()
});

const setSchema = z.object({
  setType: z.enum(["warmup", "working"]),
  setNumber: z.number().int().positive().max(20),
  weightKg: z.number().nonnegative().max(1000).nullable(),
  reps: z.number().int().positive().max(500).nullable(),
  rir: z.number().int().min(0).max(10).nullable()
});

const draftSchema = z.object({
  sets: z.record(z.string().max(80), setSchema).refine((sets) => Object.keys(sets).length <= 100),
  completedSetKeys: z.array(z.string().max(80)).max(100),
  completedExerciseKeys: z.array(z.string().max(80)).max(50)
});

const restTimerSchema = z.object({
  setKey: z.string().max(80),
  label: z.string().max(120),
  durationSeconds: z.number().int().positive().max(3600),
  startedAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  status: z.enum(["running", "finished", "dismissed"])
});

const updateSchema = z.object({
  notes: z.string().max(2000).nullable().optional(),
  draft: draftSchema.optional(),
  restTimer: restTimerSchema.nullable().optional()
});

function activeWorkoutIncludeForGym(gymId: string) {
  return {
    gym: true,
    trainingDay: {
      include: {
        exercises: {
          orderBy: { sortOrder: "asc" as const },
          include: {
            setPresets: {
              where: { gymId },
              orderBy: [{ setType: "asc" as const }, { setNumber: "asc" as const }]
            }
          }
        }
      }
    }
  };
}

async function findActiveWorkout(userId: string) {
  const existing = await prisma.activeWorkout.findUnique({
    where: { userId },
    select: { gymId: true }
  });
  if (!existing) return null;
  return prisma.activeWorkout.findUnique({
    where: { userId },
    include: activeWorkoutIncludeForGym(existing.gymId)
  });
}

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
    const activeWorkout = await findActiveWorkout(user.sub);
    return { activeWorkout: mapActiveWorkout(activeWorkout) };
  });

  app.post("/active-workout/start", async (request, reply) => {
    const parsed = startSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Training");

    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
    const existing = await findActiveWorkout(user.sub);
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
        gymId: activeGym.id,
        trainingDayId: parsed.data.trainingDayId,
        draft: {
          sets: {},
          completedSetKeys: [],
          completedExerciseKeys: []
        }
      },
      include: activeWorkoutIncludeForGym(activeGym.id)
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
      include: activeWorkoutIncludeForGym(existing.gymId)
    });

    return { activeWorkout: mapActiveWorkout(activeWorkout) };
  });

  app.delete("/active-workout", async (request) => {
    const user = request.user as { sub: string };
    await prisma.activeWorkout.deleteMany({ where: { userId: user.sub } });
    return { ok: true };
  });
}
