import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { adminRequired } from "../../middleware/adminRequired.js";
import { sendError } from "../../utils/errors.js";
import { mapCardioLog } from "../cardioLogs/routes.js";
import { deleteWorkoutHistory, mapWorkoutLogWeights } from "../workoutLogs/routes.js";

const roleSchema = z.object({
  role: z.enum(["USER", "ADMIN"])
});

function safeUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    activeTrainingPlanId: user.activeTrainingPlanId,
    trainingPlanCount: user._count?.trainingPlans,
    workoutLogCount: user._count?.workoutLogs,
    cardioLogCount: user._count?.cardioLogs
  };
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook("preHandler", adminRequired);

  app.get("/admin/users", async (request) => {
    const { query = "", limit = "50", cursor } = request.query as { query?: string; limit?: string; cursor?: string };
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const users = await prisma.user.findMany({
      where: query ? { email: { contains: query, mode: "insensitive" } } : undefined,
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { _count: { select: { trainingPlans: true, workoutLogs: true, cardioLogs: true } } }
    });
    const nextCursor = users.length > take ? users[take].id : null;
    return { users: users.slice(0, take).map(safeUser), nextCursor };
  });

  app.get("/admin/users/:userId", async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { trainingPlans: true, workoutLogs: true, cardioLogs: true } } }
    });
    if (!user) return sendError(reply, 404, "User nicht gefunden");
    return { user: safeUser(user) };
  });

  app.patch("/admin/users/:userId", async (request, reply) => {
    const parsed = roleSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Rolle");
    const { userId } = request.params as { userId: string };
    const currentUser = request.user as { sub: string };
    if (userId === currentUser.sub && parsed.data.role !== "ADMIN") {
      return sendError(reply, 400, "Du kannst dir die Admin-Rolle nicht selbst entziehen");
    }
    const user = await prisma.user.update({
      where: { id: userId },
      data: { role: parsed.data.role },
      include: { _count: { select: { trainingPlans: true, workoutLogs: true, cardioLogs: true } } }
    }).catch(() => null);
    if (!user) return sendError(reply, 404, "User nicht gefunden");
    return { user: safeUser(user) };
  });

  app.get("/admin/users/:userId/training-plans", async (request) => {
    const { userId } = request.params as { userId: string };
    const plans = await prisma.trainingPlan.findMany({
      where: { ownerUserId: userId },
      orderBy: [{ deletedAt: "asc" }, { createdAt: "desc" }],
      include: {
        days: {
          orderBy: { sortOrder: "asc" },
          include: { exercises: { orderBy: { sortOrder: "asc" } } }
        }
      }
    });
    return { plans };
  });

  app.delete("/admin/users/:userId/training-plans/:planId", async (request, reply) => {
    const { userId, planId } = request.params as { userId: string; planId: string };
    const currentUser = request.user as { sub: string };
    if (userId === currentUser.sub) return sendError(reply, 400, "Du kannst deine eigenen Pläne im Admin-Panel nicht löschen");
    const result = await prisma.$transaction(async (tx) => {
      const plan = await tx.trainingPlan.findFirst({ where: { id: planId, ownerUserId: userId, deletedAt: null } });
      if (!plan) return "missing" as const;

      const activeWorkout = await tx.activeWorkout.findFirst({
        where: { userId, trainingDay: { trainingPlanId: planId } },
        select: { id: true }
      });
      if (activeWorkout) return "active-workout" as const;

      await tx.trainingPlan.update({ where: { id: planId }, data: { deletedAt: new Date() } });
      await tx.user.updateMany({ where: { id: userId, activeTrainingPlanId: planId }, data: { activeTrainingPlanId: null } });
      return "deleted" as const;
    });
    if (result === "missing") return sendError(reply, 404, "Plan nicht gefunden");
    if (result === "active-workout") {
      return sendError(reply, 409, "Beende oder lösche zuerst das laufende Training des Benutzers", "ACTIVE_WORKOUT_CONFLICT");
    }
    return { ok: true };
  });

  app.get("/admin/users/:userId/workout-logs", async (request) => {
    const { userId } = request.params as { userId: string };
    const [logs, cardioLogs] = await Promise.all([
      prisma.workoutLog.findMany({
        where: { userId },
        orderBy: { performedAt: "desc" },
        include: {
          trainingDay: true,
          exerciseLogs: {
            orderBy: { sortOrder: "asc" },
            include: { exercise: true, sets: { orderBy: [{ setType: "asc" }, { setNumber: "asc" }] } }
          }
        }
      }),
      prisma.cardioLog.findMany({ where: { userId }, orderBy: { performedAt: "desc" } })
    ]);
    return {
      workoutLogs: logs.map(mapWorkoutLogWeights),
      cardioLogs: cardioLogs.map(mapCardioLog)
    };
  });

  app.delete("/admin/users/:userId/workout-logs", async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const currentUser = request.user as { sub: string };
    if (userId === currentUser.sub) return sendError(reply, 400, "Du kannst deine eigene Historie im Admin-Panel nicht löschen");
    const body = request.body as { confirm?: string } | null;
    if (body?.confirm !== "DELETE_HISTORY") return sendError(reply, 400, "Bestätigung fehlt");
    const deleted = await deleteWorkoutHistory(userId);
    if (!deleted) return sendError(reply, 409, "Beende oder lösche zuerst das laufende Training des Benutzers");
    return { ok: true };
  });

  app.delete("/admin/users/:userId/workout-logs/:logId", async (request, reply) => {
    const { userId, logId } = request.params as { userId: string; logId: string };
    const currentUser = request.user as { sub: string };
    if (userId === currentUser.sub) return sendError(reply, 400, "Du kannst deine eigene Historie im Admin-Panel nicht löschen");
    const existing = await prisma.workoutLog.findFirst({ where: { id: logId, userId } });
    if (!existing) return sendError(reply, 404, "Trainingseintrag nicht gefunden");
    await prisma.workoutLog.delete({ where: { id: logId } });
    return { ok: true };
  });
}
