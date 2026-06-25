import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const exerciseSchema = z.object({
  name: z.string().trim().min(1),
  warmupSets: z.number().int().min(0).max(5).default(1),
  warmupReps: z.number().int().min(1).max(50).default(10),
  workingSets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100)
});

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
      sortOrder: exercise.sortOrder
    }))
  };
}

async function ensureUserTrainingPlan(userId: string) {
  const existing = await prisma.trainingDay.findMany({
    where: { userId },
    orderBy: { sortOrder: "asc" },
    include: { exercises: { orderBy: { sortOrder: "asc" } } }
  });
  if (existing.length > 0) return existing;

  const templateDays = await prisma.trainingDay.findMany({
    where: { userId: null },
    orderBy: { sortOrder: "asc" },
    include: { exercises: { orderBy: { sortOrder: "asc" } } }
  });

  for (const day of templateDays) {
    await prisma.trainingDay.create({
      data: {
        userId,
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
            sortOrder: exercise.sortOrder
          }))
        }
      }
    });
  }

  return prisma.trainingDay.findMany({
    where: { userId },
    orderBy: { sortOrder: "asc" },
    include: { exercises: { orderBy: { sortOrder: "asc" } } }
  });
}

export async function trainingPlanRoutes(app: FastifyInstance) {
  app.get("/training-plan", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    const days = await ensureUserTrainingPlan(user.sub);
    return { days: days.map(mapDay) };
  });

  app.get("/training-plan/today", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    const days = await ensureUserTrainingPlan(user.sub);
    const day = days[0];
    return day ? { restDay: false, day: mapDay(day) } : { restDay: true };
  });

  app.get("/training-plan/next", { preHandler: authRequired }, async (request) => {
    const user = request.user as { sub: string };
    const [days, completedCount] = await Promise.all([
      ensureUserTrainingPlan(user.sub),
      prisma.workoutLog.count({ where: { userId: user.sub } })
    ]);
    const nextDay = days[completedCount % days.length];
    return { day: mapDay(nextDay), completedCount };
  });

  app.get("/training-plan/days/:weekday", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { weekday } = request.params as { weekday: string };
    if (weekday === "sunday") return { restDay: true, weekday };

    const days = await ensureUserTrainingPlan(user.sub);
    const day = days.find((candidate) => candidate.weekday === weekday);
    if (!day) return sendError(reply, 404, "Training nicht gefunden");
    return { restDay: false, day: mapDay(day) };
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
    if (day.userId !== (request.user as { sub: string }).sub) return sendError(reply, 403, "Kein Zugriff auf diesen Plan");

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
      where: { id: exerciseId, trainingDay: { userId: user.sub } }
    });
    if (!existing) return sendError(reply, 404, "Übung nicht gefunden");

    const exercise = await prisma.exercise.update({ where: { id: exerciseId }, data: parsed.data });
    return { exercise };
  });

  app.delete("/training-plan/exercises/:exerciseId", { preHandler: authRequired }, async (request, reply) => {
    const user = request.user as { sub: string };
    const { exerciseId } = request.params as { exerciseId: string };
    const existing = await prisma.exercise.findFirst({
      where: { id: exerciseId, trainingDay: { userId: user.sub } }
    });
    if (!existing) return sendError(reply, 404, "Übung nicht gefunden");
    await prisma.exercise.delete({ where: { id: exerciseId } });
    return { ok: true };
  });
}
