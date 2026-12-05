import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { ensureActiveGym } from "../gyms/helper.js";

const exerciseSchema = z.object({
  name: z.string().trim().min(1),
  warmupSets: z.number().int().min(0).max(5).default(1),
  warmupReps: z.number().int().min(1).max(50).default(10),
  workingSets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100)
});

const planSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  sourcePlanId: z.string().min(1).optional()
});

const daySchema = z.object({
  weekday: z.string().trim().min(1),
  title: z.string().trim().min(1),
  focus: z.string().trim().min(1),
  sortOrder: z.number().int().positive()
});

const standardPlanId = "00000000-0000-4000-8000-000000000001";

function mapDay(day: any) {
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
      setPresets: (exercise.setPresets ?? []).map((preset: any) => ({
        id: preset.id,
        setType: preset.setType,
        setNumber: preset.setNumber,
        weightKg: preset.weightKg === null || preset.weightKg === undefined ? null : Number(preset.weightKg),
        reps: preset.reps,
        rir: preset.rir
      }))
    }))
  };
}

function planIncludeForGym(gymId: string) {
  return {
    days: {
      orderBy: { sortOrder: "asc" as const },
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

async function clonePlan(sourcePlanId: string, ownerUserId: string, name?: string, description?: string | null, gymId?: string) {
  const activeGym = gymId ? { id: gymId } : await ensureActiveGym(ownerUserId);
  const source = await prisma.trainingPlan.findFirst({
    where: {
      id: sourcePlanId,
      deletedAt: null,
      OR: [{ isTemplate: true }, { ownerUserId }]
    },
    include: planIncludeForGym(activeGym.id)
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
                  gymId: activeGym.id,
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
    include: planIncludeForGym(activeGym.id)
  });
}

async function ensureActiveTrainingPlan(userId: string) {
  const activeGym = await ensureActiveGym(userId);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { activeTrainingPlan: { include: planIncludeForGym(activeGym.id) } }
  });

  if (user?.activeTrainingPlan && user.activeTrainingPlan.ownerUserId === userId && !user.activeTrainingPlan.deletedAt) {
    return user.activeTrainingPlan;
  }

  const existing = await prisma.trainingPlan.findFirst({
    where: { ownerUserId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: planIncludeForGym(activeGym.id)
  });
  if (existing) {
    await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: existing.id } });
    return existing;
  }

  const cloned = await clonePlan(standardPlanId, userId, "Mein Trainingsplan", null, activeGym.id);
  if (!cloned) throw new Error("Standard-Trainingsplan fehlt");
  await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: cloned.id } });
  return cloned;
}

async function findOwnedPlan(planId: string, userId: string, gymId: string) {
  return prisma.trainingPlan.findFirst({
    where: { id: planId, ownerUserId: userId, deletedAt: null },
    include: planIncludeForGym(gymId)
  });
}

async function setFallbackActivePlan(userId: string) {
  const activeGym = await ensureActiveGym(userId);
  const fallback = await prisma.trainingPlan.findFirst({
    where: { ownerUserId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: planIncludeForGym(activeGym.id)
  }) ?? await clonePlan(standardPlanId, userId, "Mein Trainingsplan", null, activeGym.id);

  if (!fallback) throw new Error("Standard-Trainingsplan fehlt");
  await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: fallback.id } });
  return fallback;
}

async function createDayWithExercises(planId: string, day: any, gymId: string) {
  return prisma.trainingDay.create({
      data: {
        trainingPlanId: planId,
        weekday: day.weekday,
        title: day.title,
        focus: day.focus,
        sortOrder: day.sortOrder,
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
      include: planIncludeForGym(gymId).days.include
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
    const [activeGym, plan] = await Promise.all([ensureActiveGym(user.sub), ensureActiveTrainingPlan(user.sub)]);
    const [completedCount] = await Promise.all([
      prisma.workoutLog.count({ where: { userId: user.sub, gymId: activeGym.id, trainingDay: { trainingPlanId: plan.id } } })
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
    const activeGym = await ensureActiveGym(user.sub);
    await ensureActiveTrainingPlan(user.sub);
    const [currentUser, plans] = await Promise.all([
      prisma.user.findUnique({ where: { id: user.sub }, select: { activeTrainingPlanId: true } }),
      prisma.trainingPlan.findMany({
        where: {
          deletedAt: null,
          OR: [{ ownerUserId: user.sub }, { isTemplate: true }]
        },
        orderBy: [{ isTemplate: "desc" }, { createdAt: "asc" }],
        include: planIncludeForGym(activeGym.id)
      })
    ]);
    return { activeTrainingPlanId: currentUser?.activeTrainingPlanId ?? null, plans: plans.map(mapPlan) };
  });

  app.post("/training-plans", { preHandler: authRequired }, async (request, reply) => {
    const parsed = planSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Plan");

    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
    const plan = parsed.data.sourcePlanId
      ? await clonePlan(parsed.data.sourcePlanId, user.sub, parsed.data.name, parsed.data.description ?? null, activeGym.id)
      : await prisma.trainingPlan.create({
          data: {
            ownerUserId: user.sub,
            name: parsed.data.name,
            description: parsed.data.description ?? null
          },
          include: planIncludeForGym(activeGym.id)
        });
    if (!plan) return sendError(reply, 404, "Quellplan nicht gefunden");

    const activeCount = await prisma.trainingPlan.count({ where: { ownerUserId: user.sub, deletedAt: null } });
    if (activeCount === 1) await prisma.user.update({ where: { id: user.sub }, data: { activeTrainingPlanId: plan.id } });
    return reply.status(201).send({ plan: mapPlan(plan) });
  });

  app.patch("/training-plans/:planId", { preHandler: authRequired }, async (request, reply) => {
    const parsed = planSchema.omit({ sourcePlanId: true }).partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Plan");

    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
    const plan = await findOwnedPlan((request.params as { planId: string }).planId, user.sub, activeGym.id);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    const updated = await prisma.trainingPlan.update({
      where: { id: plan.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(Object.prototype.hasOwnProperty.call(parsed.data, "description") ? { description: parsed.data.description ?? null } : {})
      },
      include: planIncludeForGym(activeGym.id)
    });
    return { plan: mapPlan(updated) };
  });

  app.post("/training-plans/:planId/activate", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { planId } = request.params as { planId: string };
    const activeGym = await ensureActiveGym(user.sub);
    const plan = await findOwnedPlan(planId, user.sub, activeGym.id);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");

    const activeWorkout = await prisma.activeWorkout.findFirst({
      where: { userId: user.sub },
      include: { trainingDay: true }
    });
    if (activeWorkout && activeWorkout.trainingDay.trainingPlanId !== plan.id) {
      return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training");
    }

    await prisma.user.update({ where: { id: user.sub }, data: { activeTrainingPlanId: plan.id } });
    return { plan: mapPlan(plan) };
  });

  app.delete("/training-plans/:planId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { planId } = request.params as { planId: string };
    const activeGym = await ensureActiveGym(user.sub);
    const plan = await findOwnedPlan(planId, user.sub, activeGym.id);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    if (plan.isTemplate) return sendError(reply, 400, "Standardpläne können nicht gelöscht werden");

    const activeWorkout = await prisma.activeWorkout.findFirst({
      where: { userId: user.sub, trainingDay: { trainingPlanId: plan.id } }
    });
    if (activeWorkout) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training");

    await prisma.trainingPlan.update({ where: { id: plan.id }, data: { deletedAt: new Date() } });
    const currentUser = await prisma.user.findUnique({ where: { id: user.sub }, select: { activeTrainingPlanId: true } });
    if (currentUser?.activeTrainingPlanId === plan.id) await setFallbackActivePlan(user.sub);
    return { ok: true };
  });

  app.post("/training-plans/:planId/days", { preHandler: authRequired }, async (request, reply) => {
    const parsed = daySchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingstag");
    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
    const plan = await findOwnedPlan((request.params as { planId: string }).planId, user.sub, activeGym.id);
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    const day = await createDayWithExercises(plan.id, { ...parsed.data, exercises: [] }, activeGym.id);
    return reply.status(201).send({ day: mapDay(day) });
  });

  app.patch("/training-plan/days/:dayId", { preHandler: authRequired }, async (request, reply) => {
    const parsed = daySchema.partial().safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Trainingstag");
    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
    const { dayId } = request.params as { dayId: string };
    const existing = await prisma.trainingDay.findFirst({ where: { id: dayId, trainingPlan: { ownerUserId: user.sub, deletedAt: null } } });
    if (!existing) return sendError(reply, 404, "Training nicht gefunden");
    const day = await prisma.trainingDay.update({ where: { id: dayId }, data: parsed.data, include: planIncludeForGym(activeGym.id).days.include });
    return { day: mapDay(day) };
  });

  app.delete("/training-plan/days/:dayId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { dayId } = request.params as { dayId: string };
    const existing = await prisma.trainingDay.findFirst({ where: { id: dayId, trainingPlan: { ownerUserId: user.sub, deletedAt: null } } });
    if (!existing) return sendError(reply, 404, "Training nicht gefunden");
    const blocking = await prisma.workoutLog.count({ where: { trainingDayId: dayId } });
    if (blocking > 0) return sendError(reply, 409, "Trainingstag hat Historie und kann nicht gelöscht werden");
    await prisma.trainingDay.delete({ where: { id: dayId } });
    return { ok: true };
  });

  app.post("/training-plan/days/:dayId/exercises", { preHandler: authRequired }, async (request, reply) => {
    const { dayId } = request.params as { dayId: string };
    const parsed = exerciseSchema.safeParse(request.body);
    if (!parsed.success || parsed.data.repMin > parsed.data.repMax) return sendError(reply, 400, "Ungültige Übung");

    const day = await prisma.trainingDay.findUnique({
      where: { id: dayId },
      include: { exercises: true }
    });
    if (!day) return sendError(reply, 404, "Training nicht gefunden");
    const ownedDay = await prisma.trainingDay.findFirst({
      where: { id: dayId, trainingPlan: { ownerUserId: (request.user as { sub: string }).sub, deletedAt: null } }
    });
    if (!ownedDay) return sendError(reply, 403, "Kein Zugriff auf diesen Plan");

    const exercise = await prisma.exercise.create({
      data: {
        trainingDayId: dayId,
        name: parsed.data.name,
        warmupSets: parsed.data.warmupSets,
        warmupReps: parsed.data.warmupReps,
        warmupIntensity: "leicht",
        workingSets: parsed.data.workingSets,
        repMin: parsed.data.repMin,
        repMax: parsed.data.repMax,
        category: "medium",
        sortOrder: day.exercises.length + 1
      }
    });

    return reply.status(201).send({ exercise });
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

    const exercise = await prisma.exercise.update({ where: { id: exerciseId }, data: parsed.data });
    return { exercise };
  });

  app.delete("/training-plan/exercises/:exerciseId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { exerciseId } = request.params as { exerciseId: string };
    const existing = await prisma.exercise.findFirst({
      where: { id: exerciseId, trainingDay: { trainingPlan: { ownerUserId: user.sub, deletedAt: null } } }
    });
    if (!existing) return sendError(reply, 404, "Übung nicht gefunden");
    await prisma.exercise.delete({ where: { id: exerciseId } });
    return { ok: true };
  });
}
