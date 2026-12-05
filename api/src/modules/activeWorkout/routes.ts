import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import {
  activeWorkoutDraftV2Schema,
  legacyDraftSchema,
  snapshotActiveWorkoutDraft,
  upgradeLegacyActiveWorkoutDraft
} from "./draft.js";
import { parseDateKey, toDateKey, weekdayForDate } from "../trainingSchedule/date.js";
import { ensureActiveGym } from "../gyms/helper.js";

const startSchema = z.object({
  trainingDayId: z.string().uuid(),
  scheduledForDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
});

const restTimerSchema = z.object({
  setKey: z.string(),
  label: z.string(),
  durationSeconds: z.number().int().positive(),
  startedAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  status: z.enum(["running", "finished", "dismissed"])
});

const legacyUpdateSchema = z.object({
  notes: z.string().nullable().optional(),
  draft: legacyDraftSchema.optional(),
  restTimer: restTimerSchema.nullable().optional()
});

const v2UpdateSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  notes: z.string().nullable().optional(),
  draft: activeWorkoutDraftV2Schema.optional(),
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
    scheduledForDate: toDateKey(activeWorkout.scheduledForDate),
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

async function ensureV2Draft(activeWorkout: any) {
  let current = activeWorkout;
  while (current) {
    const parsed = activeWorkoutDraftV2Schema.safeParse(current.draft);
    if (parsed.success) return { ...current, draft: parsed.data };

    const draft = upgradeLegacyActiveWorkoutDraft(current.trainingDay, current.draft);
    const upgraded = await prisma.activeWorkout.updateMany({
      where: { id: current.id, revision: current.revision },
      data: { draft: draft as Prisma.InputJsonValue, revision: { increment: 1 } }
    });
    if (upgraded.count === 1) return { ...current, draft, revision: current.revision + 1 };

    current = await prisma.activeWorkout.findUnique({
      where: { id: current.id },
      include: activeWorkoutInclude
    });
  }
  return null;
}

function updateData(body: {
  notes?: string | null;
  draft?: unknown;
  restTimer?: z.infer<typeof restTimerSchema> | null;
}) {
  const data: Prisma.ActiveWorkoutUpdateManyMutationInput = {};
  if (Object.prototype.hasOwnProperty.call(body, "notes")) data.notes = body.notes ?? null;
  if (Object.prototype.hasOwnProperty.call(body, "draft")) data.draft = body.draft as Prisma.InputJsonValue;
  if (Object.prototype.hasOwnProperty.call(body, "restTimer")) {
    data.restTimer = body.restTimer === null ? Prisma.JsonNull : (body.restTimer as Prisma.InputJsonValue);
  }
  return data;
}

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function activeWorkoutRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/active-workout", async (request) => {
    const user = request.user as { sub: string };
    const activeWorkout = await prisma.activeWorkout.findUnique({
      where: { userId: user.sub },
      include: activeWorkoutInclude
    });
    return { activeWorkout: mapActiveWorkout(await ensureV2Draft(activeWorkout)) };
  });

  app.post("/active-workout/start", async (request, reply) => {
    const parsed = startSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Training");

    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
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
        activeWorkout: mapActiveWorkout(await ensureV2Draft(existing))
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
      },
      include: {
        exercises: {
          orderBy: { sortOrder: "asc" },
          include: { setPresets: { where: { gymId: activeGym.id }, orderBy: [{ setType: "asc" }, { setNumber: "asc" }] } }
        }
      }
    });
    if (!trainingDay) return sendError(reply, 404, "Training nicht gefunden");

    const scheduledForDate = parsed.data.scheduledForDate ? parseDateKey(parsed.data.scheduledForDate) : null;
    if (parsed.data.scheduledForDate && !scheduledForDate) return sendError(reply, 400, "Ungültiges Plandatum");
    if (scheduledForDate && (!trainingDay.weekday || weekdayForDate(scheduledForDate) !== trainingDay.weekday)) {
      return sendError(reply, 409, "Training ist diesem Wochentag nicht zugeordnet", "SCHEDULE_DATE_MISMATCH");
    }
    if (scheduledForDate) {
      const completed = await prisma.workoutLog.findFirst({
        where: { userId: user.sub, scheduledForDate },
        select: { id: true }
      });
      if (completed) return sendError(reply, 409, "Diese geplante Einheit ist bereits erledigt", "SCHEDULE_ALREADY_COMPLETED");
    }

    let activeWorkout;
    try {
      activeWorkout = await prisma.activeWorkout.create({
        data: {
          userId: user.sub,
          gymId: activeGym.id,
          trainingDayId: parsed.data.trainingDayId,
          scheduledForDate,
          draft: snapshotActiveWorkoutDraft(trainingDay) as Prisma.InputJsonValue
        },
        include: activeWorkoutInclude
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const current = await prisma.activeWorkout.findUnique({
        where: { userId: user.sub },
        include: activeWorkoutInclude
      });
      if (!current) throw error;
      return reply.status(409).send({
        error: { message: "Es läuft bereits ein Training.", code: "ACTIVE_WORKOUT_EXISTS" },
        activeWorkout: mapActiveWorkout(await ensureV2Draft(current))
      });
    }

    return reply.status(201).send({ activeWorkout: mapActiveWorkout(activeWorkout) });
  });

  app.patch("/active-workout", async (request, reply) => {
    const user = request.user as { sub: string };
    const isV2Write = typeof request.body === "object" && request.body !== null && "expectedRevision" in request.body;

    if (isV2Write) {
      const parsed = v2UpdateSchema.safeParse(request.body);
      if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingsstand");

      const updated = await prisma.activeWorkout.updateMany({
        where: { userId: user.sub, revision: parsed.data.expectedRevision },
        data: { ...updateData(parsed.data), revision: { increment: 1 } }
      });
      const current = await prisma.activeWorkout.findUnique({
        where: { userId: user.sub },
        include: activeWorkoutInclude
      });
      if (!current) return sendError(reply, 404, "Kein aktives Training gefunden");
      const normalized = await ensureV2Draft(current);
      if (updated.count === 0) {
        return reply.status(409).send({
          error: { message: "Der Trainingsstand wurde zwischenzeitlich geändert.", code: "STALE_WORKOUT_DRAFT" },
          activeWorkout: mapActiveWorkout(normalized)
        });
      }
      return { activeWorkout: mapActiveWorkout(normalized) };
    }

    const parsed = legacyUpdateSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingsstand");
    try {
      const activeWorkout = await prisma.activeWorkout.update({
        where: { userId: user.sub },
        data: { ...updateData(parsed.data), revision: { increment: 1 } },
        include: activeWorkoutInclude
      });
      return { activeWorkout: mapActiveWorkout(await ensureV2Draft(activeWorkout)) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return sendError(reply, 404, "Kein aktives Training gefunden");
      }
      throw error;
    }
  });

  app.delete("/active-workout", async (request) => {
    const user = request.user as { sub: string };
    await prisma.activeWorkout.deleteMany({ where: { userId: user.sub } });
    return { ok: true };
  });
}
