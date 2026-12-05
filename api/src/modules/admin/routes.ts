import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { adminRequired } from "../../middleware/adminRequired.js";
import { sendError } from "../../utils/errors.js";

const roleSchema = z.object({
  role: z.enum(["USER", "ADMIN"])
});

const aiUsageQuerySchema = z.object({
  range: z.enum(["7d", "30d", "90d", "all"]).default("30d"),
  userId: z.string().uuid().optional()
});

function safeUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt,
    activeTrainingPlanId: user.activeTrainingPlanId,
    trainingPlanCount: user._count?.trainingPlans,
    workoutLogCount: user._count?.workoutLogs
  };
}

function rangeStart(range: z.infer<typeof aiUsageQuerySchema>["range"]) {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - days);
  return start;
}

function decimalNumber(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function round(value: number, decimals = 6) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook("preHandler", adminRequired);

  app.get("/admin/users", async (request) => {
    const { query = "", limit = "50", cursor } = request.query as { query?: string; limit?: string; cursor?: string };
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const users = await prisma.user.findMany({
      where: query
        ? {
            OR: [
              { email: { contains: query, mode: "insensitive" } },
              { username: { contains: query.toLowerCase(), mode: "insensitive" } }
            ]
          }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { _count: { select: { trainingPlans: true, workoutLogs: true } } }
    });
    const nextCursor = users.length > take ? users[take].id : null;
    return { users: users.slice(0, take).map(safeUser), nextCursor };
  });

  app.get("/admin/users/:userId", async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { trainingPlans: true, workoutLogs: true } } }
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
      include: { _count: { select: { trainingPlans: true, workoutLogs: true } } }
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
    const plan = await prisma.trainingPlan.findFirst({ where: { id: planId, ownerUserId: userId } });
    if (!plan) return sendError(reply, 404, "Plan nicht gefunden");
    await prisma.trainingPlan.update({ where: { id: planId }, data: { deletedAt: new Date() } });
    await prisma.user.updateMany({ where: { id: userId, activeTrainingPlanId: planId }, data: { activeTrainingPlanId: null } });
    return { ok: true };
  });

  app.get("/admin/users/:userId/workout-logs", async (request) => {
    const { userId } = request.params as { userId: string };
    const logs = await prisma.workoutLog.findMany({
      where: { userId },
      orderBy: { performedAt: "desc" },
      include: {
        gym: true,
        trainingDay: true,
        cardioLogs: { orderBy: { sortOrder: "asc" } },
        exerciseLogs: {
          orderBy: { sortOrder: "asc" },
          include: { exercise: true, sets: { orderBy: [{ setType: "asc" }, { setNumber: "asc" }] } }
        }
      }
    });
    return { workoutLogs: logs };
  });

  app.delete("/admin/users/:userId/workout-logs", async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const currentUser = request.user as { sub: string };
    if (userId === currentUser.sub) return sendError(reply, 400, "Du kannst deine eigene Historie im Admin-Panel nicht löschen");
    const body = request.body as { confirm?: string } | null;
    if (body?.confirm !== "DELETE_HISTORY") return sendError(reply, 400, "Bestätigung fehlt");
    await prisma.workoutLog.deleteMany({ where: { userId } });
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

  app.get("/admin/ai-usage", async (request, reply) => {
    const parsed = aiUsageQuerySchema.safeParse(request.query);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Zeitraum");
    const start = rangeStart(parsed.data.range);
    const where = {
      ...(start ? { createdAt: { gte: start } } : {}),
      ...(parsed.data.userId ? { userId: parsed.data.userId } : {})
    };

    const [aggregate, statusGroups, typeGroups, modelGroups, userGroups, recentRequests] = await Promise.all([
      prisma.aiUsageLog.aggregate({
        where,
        _count: { _all: true },
        _sum: {
          promptTokens: true,
          completionTokens: true,
          totalTokens: true,
          costUsd: true
        }
      }),
      prisma.aiUsageLog.groupBy({
        by: ["status"],
        where,
        _count: { _all: true }
      }),
      prisma.aiUsageLog.groupBy({
        by: ["requestType"],
        where,
        _count: { _all: true },
        _sum: { totalTokens: true, costUsd: true }
      }),
      prisma.aiUsageLog.groupBy({
        by: ["model"],
        where,
        _count: { _all: true },
        _sum: { totalTokens: true, costUsd: true },
        orderBy: { _count: { model: "desc" } }
      }),
      prisma.aiUsageLog.groupBy({
        by: ["userId"],
        where,
        _count: { _all: true },
        _sum: { totalTokens: true, costUsd: true },
        orderBy: { _sum: { totalTokens: "desc" } },
        take: 10
      }),
      prisma.aiUsageLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 25,
        include: { user: { select: { id: true, email: true, username: true } } }
      })
    ]);

    const topUserIds = userGroups.map((group) => group.userId).filter((userId): userId is string => Boolean(userId));
    const users = topUserIds.length > 0
      ? await prisma.user.findMany({ where: { id: { in: topUserIds } }, select: { id: true, email: true, username: true } })
      : [];
    const userById = new Map(users.map((user) => [user.id, user]));
    const requestCount = aggregate._count._all;
    const promptTokens = aggregate._sum.promptTokens ?? 0;
    const completionTokens = aggregate._sum.completionTokens ?? 0;
    const totalTokens = aggregate._sum.totalTokens ?? 0;
    const costUsd = decimalNumber(aggregate._sum.costUsd);
    const successfulRequestCount = statusGroups.find((group) => group.status === "SUCCESS")?._count._all ?? 0;
    const failedRequestCount = statusGroups.find((group) => group.status === "ERROR")?._count._all ?? 0;

    return {
      range: parsed.data.range,
      totals: {
        requestCount,
        successfulRequestCount,
        failedRequestCount,
        promptTokens,
        completionTokens,
        totalTokens,
        costUsd: round(costUsd),
        averageTotalTokensPerRequest: requestCount > 0 ? round(totalTokens / requestCount, 2) : 0,
        averageCostUsdPerRequest: requestCount > 0 ? round(costUsd / requestCount) : 0
      },
      byRequestType: typeGroups.map((group) => {
        const groupCost = decimalNumber(group._sum.costUsd);
        const groupCount = group._count._all;
        return {
          requestType: group.requestType,
          requestCount: groupCount,
          totalTokens: group._sum.totalTokens ?? 0,
          costUsd: round(groupCost),
          averageTotalTokensPerRequest: groupCount > 0 ? round((group._sum.totalTokens ?? 0) / groupCount, 2) : 0,
          averageCostUsdPerRequest: groupCount > 0 ? round(groupCost / groupCount) : 0
        };
      }),
      byModel: modelGroups.map((group) => ({
        model: group.model,
        requestCount: group._count._all,
        totalTokens: group._sum.totalTokens ?? 0,
        costUsd: round(decimalNumber(group._sum.costUsd))
      })),
      topUsers: userGroups.map((group) => {
        const user = group.userId ? userById.get(group.userId) : null;
        return {
          userId: group.userId,
          email: user?.email ?? null,
          username: user?.username ?? null,
          requestCount: group._count._all,
          totalTokens: group._sum.totalTokens ?? 0,
          costUsd: round(decimalNumber(group._sum.costUsd))
        };
      }),
      recentRequests: recentRequests.map((log) => ({
        id: log.id,
        createdAt: log.createdAt,
        userId: log.userId,
        email: log.user?.email ?? null,
        requestType: log.requestType,
        model: log.model,
        status: log.status,
        promptTokens: log.promptTokens,
        completionTokens: log.completionTokens,
        totalTokens: log.totalTokens,
        costUsd: log.costUsd === null ? null : round(Number(log.costUsd)),
        errorMessage: log.errorMessage
      }))
    };
  });
}
