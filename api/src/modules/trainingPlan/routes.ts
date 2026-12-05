import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { trainingPlanImportSchema } from "./importSchema.js";
import { isExactIdOrder } from "./order.js";

const exerciseSchema = z.object({
  name: z.string().trim().min(1),
  warmupSets: z.number().int().min(0).max(5).default(1),
  warmupReps: z.number().int().min(1).max(50).default(10),
  warmupIntensity: z.string().trim().min(1).optional(),
  workingSets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  category: z.string().trim().min(1).optional()
});

const weekdaySchema = z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);

const planSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  sourcePlanId: z.string().min(1).optional()
});

const daySchema = z.object({
  weekday: weekdaySchema.nullable().optional(),
  title: z.string().trim().min(1),
  focus: z.string().trim().min(1)
});

const dayOrderSchema = z.object({ dayIds: z.array(z.string().uuid()) });
const exerciseOrderSchema = z.object({ exerciseIds: z.array(z.string().uuid()) });

const standardPlanId = "00000000-0000-4000-8000-000000000001";

function mapSetPresets(presets: any[]) {
  return presets.map((preset: any) => ({
    id: preset.id,
    setType: preset.setType,
    setNumber: preset.setNumber,
    weightKg: preset.weightKg === null || preset.weightKg === undefined ? null : Number(preset.weightKg),
    reps: preset.reps,
    rir: preset.rir
  }));
}

export function mapDay(day: any) {
  return {
    id: day.id,
    weekday: day.weekday,
    title: day.title,
    focus: day.focus,
    sortOrder: day.sortOrder,
    exercises: day.exercises.map((exercise: any) => ({
      id: exercise.id,
      name: exercise.name,
      warmup: {
        sets: exercise.warmupSets,
        reps: exercise.warmupReps,
        intensity: exercise.warmupIntensity
      },
      workingSets: exercise.workingSets,
      repRange: { min: exercise.repMin, max: exercise.repMax },
      category: exercise.category,
      sortOrder: exercise.sortOrder,
      setPresets: mapSetPresets(exercise.setPresets ?? [])
    }))
  };
}

const planInclude = {
  days: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      exercises: {
        orderBy: { sortOrder: "asc" as const },
        include: { setPresets: { orderBy: [{ setType: "asc" as const }, { setNumber: "asc" as const }] } }
      }
    }
  }
};

function mapPlan(plan: any) {
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    isTemplate: plan.isTemplate,
    ownerUserId: plan.ownerUserId,
    deletedAt: plan.deletedAt,
    days: (plan.days ?? []).map(mapDay)
  };
}

async function clonePlan(sourcePlanId: string, ownerUserId: string, name?: string, description?: string | null) {
  const source = await prisma.trainingPlan.findFirst({
    where: {
      id: sourcePlanId,
      deletedAt: null,
      OR: [{ isTemplate: true }, { ownerUserId }]
    },
    include: planInclude
  });
  if (!source) return null;

  return prisma.trainingPlan.create({
    data: {
      ownerUserId,
      name: name ?? source.name,
      description: description ?? source.description,
      isTemplate: false,
      days: {
        create: source.days.map((day) => ({
          weekday: day.weekday,
          title: day.title,
          focus: day.focus,
          sortOrder: day.sortOrder,
          exercises: {
            create: day.exercises.map((exercise) => ({
              name: exercise.name,
              warmupSets: exercise.warmupSets,
              warmupReps: exercise.warmupReps,
              warmupIntensity: exercise.warmupIntensity,
              workingSets: exercise.workingSets,
              repMin: exercise.repMin,
              repMax: exercise.repMax,
              category: exercise.category,
              sortOrder: exercise.sortOrder,
              setPresets: {
                create: exercise.setPresets.map((preset) => ({
                  gymId: preset.gymId,
                  setType: preset.setType,
                  setNumber: preset.setNumber,
                  weightKg: preset.weightKg,
                  reps: preset.reps,
                  rir: preset.rir
                }))
              }
            }))
          }
        }))
      }
    },
    include: planInclude
  });
}

export async function ensureActiveTrainingPlan(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { activeTrainingPlan: { include: planInclude } }
  });

  if (user?.activeTrainingPlan && user.activeTrainingPlan.ownerUserId === userId && !user.activeTrainingPlan.deletedAt) {
    return user.activeTrainingPlan;
  }

  const existing = await prisma.trainingPlan.findFirst({
    where: { ownerUserId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: planInclude
  });
  if (existing) {
    await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: existing.id } });
    return existing;
  }

  const cloned = await clonePlan(standardPlanId, userId, "Mein Trainingsplan");
  if (!cloned) throw new Error("Standard-Trainingsplan fehlt");
  await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: cloned.id } });
  return cloned;
}

async function findOwnedPlan(planId: string, userId: string) {
  return prisma.trainingPlan.findFirst({
    where: { id: planId, ownerUserId: userId, deletedAt: null },
    include: planInclude
  });
}

async function setFallbackActivePlan(userId: string) {
  const fallback = await prisma.trainingPlan.findFirst({
    where: { ownerUserId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: planInclude
  }) ?? await clonePlan(standardPlanId, userId, "Mein Trainingsplan");

  if (!fallback) throw new Error("Standard-Trainingsplan fehlt");
  await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: fallback.id } });
  return fallback;
}

class WeekdayAssignmentConflict extends Error {}

async function createDayWithExercises(planId: string, userId: string, day: any) {
  return prisma.$transaction(async (tx) => {
    const ownedPlan = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "TrainingPlan"
      WHERE "id" = ${planId} AND "ownerUserId" = ${userId} AND "deletedAt" IS NULL
      FOR UPDATE
    `;
    if (ownedPlan.length === 0) throw new Error("Owned plan disappeared while appending a day");
    if (day.weekday) {
      const occupied = await tx.trainingDay.findFirst({
        where: { trainingPlanId: planId, weekday: day.weekday },
        select: { id: true }
      });
      if (occupied) throw new WeekdayAssignmentConflict();
    }
    const lastDay = await tx.trainingDay.findFirst({
      where: { trainingPlanId: planId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true }
    });
    return tx.trainingDay.create({
      data: {
        trainingPlanId: planId,
        weekday: day.weekday ?? null,
        title: day.title,
        focus: day.focus,
        sortOrder: (lastDay?.sortOrder ?? 0) + 1,
        exercises: {
          create: (day.exercises ?? []).map((exercise: any) => ({
            name: exercise.name,
            warmupSets: exercise.warmupSets,
            warmupReps: exercise.warmupReps,
            warmupIntensity: exercise.warmupIntensity,
            workingSets: exercise.workingSets,
            repMin: exercise.repMin,
            repMax: exercise.repMax,
            category: exercise.category,
            sortOrder: exercise.sortOrder
          }))
        }
      },
      include: planInclude.days.include
    });
  });
}

export async function trainingPlanRoutes(app: FastifyInstance) {
  app.get("/training-plan", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    const plan = await ensureActiveTrainingPlan(user.sub);
    return { plan: mapPlan(plan), days: plan.days.map(mapDay) };
  });

  app.get("/training-plan/today", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    const plan = await ensureActiveTrainingPlan(user.sub);
    const day = plan.days[0];
    return day ? { restDay: false, day: mapDay(day) } : { restDay: true };
  });

  app.get("/training-plan/next", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    const plan = await ensureActiveTrainingPlan(user.sub);
    const [completedCount] = await Promise.all([
      prisma.workoutLog.count({ where: { userId: user.sub, trainingDay: { trainingPlanId: plan.id } } })
    ]);
    if (plan.days.length === 0) return { day: null, completedCount };
    const nextDay = plan.days[completedCount % plan.days.length];
    return { day: mapDay(nextDay), completedCount };
  });

  app.get("/training-plan/days/:weekday", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { weekday } = request.params as { weekday: string };
    if (weekday === "sunday") return { restDay: true, weekday };

    const plan = await ensureActiveTrainingPlan(user.sub);
    const day = plan.days.find((candidate) => candidate.weekday === weekday);
    if (!day) return sendError(reply, 404, "Training nicht gefunden");
    return { restDay: false, day: mapDay(day) };
  });

  app.get("/training-plans", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    await ensureActiveTrainingPlan(user.sub);
    const [currentUser, plans] = await Promise.all([
      prisma.user.findUnique({ where: { id: user.sub }, select: { activeTrainingPlanId: true } }),
      prisma.trainingPlan.findMany({
        where: {
          deletedAt: null,
          OR: [{ ownerUserId: user.sub }, { isTemplate: true }]
        },
        orderBy: [{ isTemplate: "desc" }, { createdAt: "asc" }],
        include: planInclude
      })
    ]);
    return { activeTrainingPlanId: currentUser?.activeTrainingPlanId ?? null, plans: plans.map(mapPlan) };
  });

  app.post("/training-plans", { preHandler: authRequired }, async (request, reply) => {
    const parsed = planSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Plan");

    const user = request.user as { sub: string };
    const plan = parsed.data.sourcePlanId
      ? await clonePlan(parsed.data.sourcePlanId, user.sub, parsed.data.name, parsed.data.description ?? null)
      : await prisma.trainingPlan.create({
          data: {
            ownerUserId: user.sub,
            name: parsed.data.name,
            description: parsed.data.description ?? null
          },
          include: planInclude
        });
    if (!plan) return sendError(reply, 404, "Quellplan nicht gefunden");

    const activeCount = await prisma.trainingPlan.count({ where: { ownerUserId: user.sub, deletedAt: null } });
    if (activeCount === 1) await prisma.user.update({ where: { id: user.sub }, data: { activeTrainingPlanId: plan.id } });
    return reply.status(201).send({ plan: mapPlan(plan) });
  });

  app.post("/training-plans/import", { preHandler: authRequired }, async (request, reply) => {
    const parsed = trainingPlanImportSchema.safeParse(request.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const location = issue.path.length ? ` bei ${issue.path.join(".")}` : "";
      return sendError(reply, 400, `Ungültiges Importformat${location}: ${issue.message}`, "INVALID_PLAN_IMPORT");
    }

    const user = request.user as { sub: string };
    const imported = parsed.data;
    const plan = await prisma.trainingPlan.create({
      data: {
        ownerUserId: user.sub,
        name: imported.name,
        description: imported.description ?? null,
        isTemplate: false,
        days: {
          create: imported.days.map((day, dayIndex) => ({
            weekday: day.weekday ?? null,
            title: day.title,
            focus: day.focus,
            sortOrder: dayIndex + 1,
            exercises: {
              create: day.exercises.map((exercise, exerciseIndex) => ({
                name: exercise.name,
                warmupSets: exercise.warmupSets,
                warmupReps: exercise.warmupReps,
                warmupIntensity: exercise.warmupIntensity,
                workingSets: exercise.workingSets,
                repMin: exercise.repMin,
                repMax: exercise.repMax,
                category: exercise.category,
                sortOrder: exerciseIndex + 1
              }))
            }
          }))
        }
      },
      include: planInclude
    });

    return reply.status(201).send({ plan: mapPlan(plan) });
  });

  app.patch("/training-plans/:planId", { preHandler: authRequired }, async (request, reply) => {
    const parsed = planSchema.omit({ sourcePlanId: true }).partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Plan");

    const user = request.user as { sub: string };
    const plan = await findOwnedPlan((request.params as { planId: string }).planId, user.sub);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    const updated = await prisma.trainingPlan.update({
      where: { id: plan.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(Object.prototype.hasOwnProperty.call(parsed.data, "description") ? { description: parsed.data.description ?? null } : {})
      },
      include: planInclude
    });
    return { plan: mapPlan(updated) };
  });

  app.post("/training-plans/:planId/activate", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { planId } = request.params as { planId: string };
    const plan = await findOwnedPlan(planId, user.sub);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");

    const activeWorkout = await prisma.activeWorkout.findFirst({
      where: { userId: user.sub },
      include: { trainingDay: true }
    });
    if (activeWorkout && activeWorkout.trainingDay.trainingPlanId !== plan.id) {
      return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    }

    await prisma.user.update({ where: { id: user.sub }, data: { activeTrainingPlanId: plan.id } });
    return { plan: mapPlan(plan) };
  });

  app.delete("/training-plans/:planId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { planId } = request.params as { planId: string };
    const plan = await findOwnedPlan(planId, user.sub);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    if (plan.isTemplate) return sendError(reply, 400, "Standardpläne können nicht gelöscht werden");

    const activeWorkout = await prisma.activeWorkout.findFirst({
      where: { userId: user.sub, trainingDay: { trainingPlanId: plan.id } }
    });
    if (activeWorkout) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");

    await prisma.trainingPlan.update({ where: { id: plan.id }, data: { deletedAt: new Date() } });
    const currentUser = await prisma.user.findUnique({ where: { id: user.sub }, select: { activeTrainingPlanId: true } });
    if (currentUser?.activeTrainingPlanId === plan.id) await setFallbackActivePlan(user.sub);
    return { ok: true };
  });

  app.post("/training-plans/:planId/days", { preHandler: authRequired }, async (request, reply) => {
    const parsed = daySchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingstag");
    const user = request.user as { sub: string };
    const plan = await findOwnedPlan((request.params as { planId: string }).planId, user.sub);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    try {
      const day = await createDayWithExercises(plan.id, user.sub, { ...parsed.data, exercises: [] });
      return reply.status(201).send({ day: mapDay(day) });
    } catch (error) {
      if (error instanceof WeekdayAssignmentConflict) {
        return sendError(reply, 409, "Dieser Wochentag ist bereits belegt", "WEEKDAY_ALREADY_ASSIGNED");
      }
      throw error;
    }
  });

  app.put("/training-plans/:planId/days/reorder", { preHandler: authRequired }, async (request, reply) => {
    const parsed = dayOrderSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Reihenfolge");
    const user = request.user as { sub: string };
    const { planId } = request.params as { planId: string };

    const result = await prisma.$transaction(async (tx) => {
      const plan = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "TrainingPlan"
        WHERE "id" = ${planId} AND "ownerUserId" = ${user.sub} AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (plan.length === 0) return { status: "missing" as const };
      const days = await tx.trainingDay.findMany({
        where: { trainingPlanId: planId },
        orderBy: { sortOrder: "asc" },
        select: { id: true }
      });
      if (!isExactIdOrder(days.map((day) => day.id), parsed.data.dayIds)) return { status: "invalid" as const };

      for (const [index, id] of parsed.data.dayIds.entries()) {
        await tx.trainingDay.update({ where: { id }, data: { sortOrder: -(index + 1) } });
      }
      for (const [index, id] of parsed.data.dayIds.entries()) {
        await tx.trainingDay.update({ where: { id }, data: { sortOrder: index + 1 } });
      }
      return { status: "ok" as const };
    });

    if (result.status === "missing") return sendError(reply, 404, "Plan nicht gefunden");
    if (result.status === "invalid") return sendError(reply, 400, "Die Reihenfolge muss alle Trainingstage genau einmal enthalten", "INVALID_DAY_ORDER");
    return { ok: true };
  });

  app.patch("/training-plan/days/:dayId", { preHandler: authRequired }, async (request, reply) => {
    const parsed = daySchema.partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingstag");
    const user = request.user as { sub: string };
    const { dayId } = request.params as { dayId: string };
    const existing = await prisma.trainingDay.findFirst({ where: { id: dayId, trainingPlan: { ownerUserId: user.sub, deletedAt: null } } });
    if (!existing) return sendError(reply, 404, "Training nicht gefunden");
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TrainingPlan" WHERE "id" = ${existing.trainingPlanId} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({ where: { userId: user.sub, trainingDayId: dayId } });
      if (activeWorkout) return { status: "active" as const };
      if (parsed.data.weekday) {
        const occupied = await tx.trainingDay.findFirst({
          where: { trainingPlanId: existing.trainingPlanId, weekday: parsed.data.weekday, id: { not: dayId } },
          select: { id: true }
        });
        if (occupied) return { status: "weekday" as const };
      }
      const day = await tx.trainingDay.update({
        where: { id: dayId },
        data: {
          ...(parsed.data.weekday !== undefined ? { weekday: parsed.data.weekday } : {}),
          ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
          ...(parsed.data.focus !== undefined ? { focus: parsed.data.focus } : {})
        },
        include: planInclude.days.include
      });
      return { status: "ok" as const, day };
    });
    if (result.status === "active") return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    if (result.status === "weekday") return sendError(reply, 409, "Dieser Wochentag ist bereits belegt", "WEEKDAY_ALREADY_ASSIGNED");
    return { day: mapDay(result.day) };
  });

  app.delete("/training-plan/days/:dayId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { dayId } = request.params as { dayId: string };
    const existing = await prisma.trainingDay.findFirst({ where: { id: dayId, trainingPlan: { ownerUserId: user.sub, deletedAt: null } } });
    if (!existing) return sendError(reply, 404, "Training nicht gefunden");
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TrainingDay" WHERE "id" = ${dayId} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({ where: { userId: user.sub, trainingDayId: dayId } });
      if (activeWorkout) return "active" as const;
      const blocking = await tx.workoutLog.count({ where: { trainingDayId: dayId } });
      if (blocking > 0) return "history" as const;
      await tx.trainingDay.delete({ where: { id: dayId } });
      const remaining = await tx.trainingDay.findMany({
        where: { trainingPlanId: existing.trainingPlanId },
        orderBy: { sortOrder: "asc" },
        select: { id: true }
      });
      for (const [index, day] of remaining.entries()) {
        await tx.trainingDay.update({ where: { id: day.id }, data: { sortOrder: index + 1 } });
      }
      return "deleted" as const;
    });
    if (result === "active") return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    if (result === "history") return sendError(reply, 409, "Trainingstag hat Historie und kann nicht gelöscht werden", "WORKOUT_HISTORY_CONFLICT");
    return { ok: true };
  });

  app.post("/training-plan/days/:dayId/exercises", { preHandler: authRequired }, async (request, reply) => {
    const { dayId } = request.params as { dayId: string };
    const parsed = exerciseSchema.safeParse(request.body);
    if (!parsed.success || parsed.data.repMin > parsed.data.repMax) return sendError(reply, 400, "Ungültige Übung");
    const user = request.user as { sub: string };
    const ownedDay = await prisma.trainingDay.findFirst({
      where: { id: dayId, trainingPlan: { ownerUserId: user.sub, deletedAt: null } }
    });
    if (!ownedDay) return sendError(reply, 404, "Training nicht gefunden");
    const exercise = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TrainingDay" WHERE "id" = ${dayId} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({ where: { userId: user.sub, trainingDayId: dayId } });
      if (activeWorkout) return null;
      const lastExercise = await tx.exercise.findFirst({
        where: { trainingDayId: dayId },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true }
      });
      return tx.exercise.create({
        data: {
          trainingDayId: dayId,
          name: parsed.data.name,
          warmupSets: parsed.data.warmupSets,
          warmupReps: parsed.data.warmupReps,
          warmupIntensity: parsed.data.warmupIntensity ?? "leicht",
          workingSets: parsed.data.workingSets,
          repMin: parsed.data.repMin,
          repMax: parsed.data.repMax,
          category: parsed.data.category ?? "medium",
          sortOrder: (lastExercise?.sortOrder ?? 0) + 1
        }
      });
    });
    if (!exercise) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");

    return reply.status(201).send({ exercise });
  });

  app.put("/training-plan/days/:dayId/exercises/reorder", { preHandler: authRequired }, async (request, reply) => {
    const parsed = exerciseOrderSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Reihenfolge");
    const user = request.user as { sub: string };
    const { dayId } = request.params as { dayId: string };

    const result = await prisma.$transaction(async (tx) => {
      const day = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT day."id"
        FROM "TrainingDay" AS day
        INNER JOIN "TrainingPlan" AS plan ON plan."id" = day."trainingPlanId"
        WHERE day."id" = ${dayId} AND plan."ownerUserId" = ${user.sub} AND plan."deletedAt" IS NULL
        FOR UPDATE OF day
      `;
      if (day.length === 0) return { status: "missing" as const };
      const exercises = await tx.exercise.findMany({
        where: { trainingDayId: dayId },
        orderBy: { sortOrder: "asc" },
        select: { id: true }
      });
      if (!isExactIdOrder(exercises.map((exercise) => exercise.id), parsed.data.exerciseIds)) {
        return { status: "invalid" as const };
      }
      const activeWorkout = await tx.activeWorkout.findFirst({ where: { userId: user.sub, trainingDayId: dayId } });
      if (activeWorkout) return { status: "conflict" as const };

      for (const [index, id] of parsed.data.exerciseIds.entries()) {
        await tx.exercise.update({ where: { id }, data: { sortOrder: -(index + 1) } });
      }
      for (const [index, id] of parsed.data.exerciseIds.entries()) {
        await tx.exercise.update({ where: { id }, data: { sortOrder: index + 1 } });
      }
      return { status: "ok" as const };
    });

    if (result.status === "missing") return sendError(reply, 404, "Training nicht gefunden");
    if (result.status === "invalid") return sendError(reply, 400, "Die Reihenfolge muss alle Übungen genau einmal enthalten", "INVALID_EXERCISE_ORDER");
    if (result.status === "conflict") return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    return { ok: true };
  });

  app.patch("/training-plan/exercises/:exerciseId", { preHandler: authRequired }, async (request, reply) => {
    const { exerciseId } = request.params as { exerciseId: string };
    const parsed = exerciseSchema.partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Übung");
    if (parsed.data.repMin !== undefined && parsed.data.repMax !== undefined && parsed.data.repMin > parsed.data.repMax) {
      return sendError(reply, 400, "Der Wiederholungsbereich ist ungültig");
    }

    const user = request.user as { sub: string };
    const existing = await prisma.exercise.findFirst({
      where: { id: exerciseId, trainingDay: { trainingPlan: { ownerUserId: user.sub, deletedAt: null } } }
    });
    if (!existing) return sendError(reply, 404, "Übung nicht gefunden");
    const repMin = parsed.data.repMin ?? existing.repMin;
    const repMax = parsed.data.repMax ?? existing.repMax;
    if (repMin > repMax) return sendError(reply, 400, "Der Wiederholungsbereich ist ungültig");
    const nameOnlyUpdate = Object.keys(parsed.data).every((key) => key === "name");
    const exercise = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TrainingDay" WHERE "id" = ${existing.trainingDayId} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({
        where: { userId: user.sub, trainingDayId: existing.trainingDayId }
      });
      // The active workout owns a start-time snapshot, so renaming the future plan is safe.
      if (activeWorkout && !nameOnlyUpdate) return null;
      return tx.exercise.update({ where: { id: exerciseId }, data: parsed.data });
    });
    if (!exercise) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    return { exercise };
  });

  app.post("/training-plan/exercises/:exerciseId/duplicate", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { exerciseId } = request.params as { exerciseId: string };
    const existing = await prisma.exercise.findFirst({
      where: { id: exerciseId, trainingDay: { trainingPlan: { ownerUserId: user.sub, deletedAt: null } } },
      include: { setPresets: true }
    });
    if (!existing) return sendError(reply, 404, "Übung nicht gefunden");
    const exercise = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TrainingDay" WHERE "id" = ${existing.trainingDayId} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({
        where: { userId: user.sub, trainingDayId: existing.trainingDayId }
      });
      if (activeWorkout) return null;
      const lastExercise = await tx.exercise.findFirst({
        where: { trainingDayId: existing.trainingDayId },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true }
      });
      return tx.exercise.create({
        data: {
          trainingDayId: existing.trainingDayId,
          name: existing.name,
          warmupSets: existing.warmupSets,
          warmupReps: existing.warmupReps,
          warmupIntensity: existing.warmupIntensity,
          workingSets: existing.workingSets,
          repMin: existing.repMin,
          repMax: existing.repMax,
          category: existing.category,
          sortOrder: (lastExercise?.sortOrder ?? 0) + 1,
          setPresets: {
            create: existing.setPresets.map((preset) => ({
              gymId: preset.gymId,
              setType: preset.setType,
              setNumber: preset.setNumber,
              weightKg: preset.weightKg,
              reps: preset.reps,
              rir: preset.rir
            }))
          }
        },
        include: { setPresets: true }
      });
    });
    if (!exercise) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    return reply.status(201).send({ exercise: { ...exercise, setPresets: mapSetPresets(exercise.setPresets) } });
  });

  app.delete("/training-plan/exercises/:exerciseId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { exerciseId } = request.params as { exerciseId: string };
    const existing = await prisma.exercise.findFirst({
      where: { id: exerciseId, trainingDay: { trainingPlan: { ownerUserId: user.sub, deletedAt: null } } }
    });
    if (!existing) return sendError(reply, 404, "Übung nicht gefunden");
    const deleted = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TrainingDay" WHERE "id" = ${existing.trainingDayId} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({
        where: { userId: user.sub, trainingDayId: existing.trainingDayId }
      });
      if (activeWorkout) return false;
      await tx.exercise.delete({ where: { id: exerciseId } });
      const remaining = await tx.exercise.findMany({
        where: { trainingDayId: existing.trainingDayId },
        orderBy: { sortOrder: "asc" },
        select: { id: true }
      });
      for (const [index, exercise] of remaining.entries()) {
        await tx.exercise.update({ where: { id: exercise.id }, data: { sortOrder: index + 1 } });
      }
      return true;
    });
    if (!deleted) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    return { ok: true };
  });
}
