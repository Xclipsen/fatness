import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512)
  })
});

const scheduleSchema = z.object({
  activeWorkoutId: z.string().uuid(),
  setKey: z.string().min(1).max(200),
  label: z.string().min(1).max(200),
  startedAt: z.string().datetime(),
  endsAt: z.string().datetime()
});

const cancelSchema = scheduleSchema.pick({
  activeWorkoutId: true,
  setKey: true,
  startedAt: true
});

function timerKey(input: z.infer<typeof cancelSchema>) {
  return `${input.setKey}:${input.startedAt}`;
}

export async function pushRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/push/public-key", async (_request, reply) => {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return sendError(reply, 503, "Push-Benachrichtigungen sind noch nicht konfiguriert");
    }
    return { publicKey: env.VAPID_PUBLIC_KEY };
  });

  app.post("/push/subscriptions", async (request, reply) => {
    const parsed = subscriptionSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Push-Abonnement");
    const user = request.user as { sub: string };
    const existing = await prisma.pushSubscription.findUnique({
      where: { endpoint: parsed.data.endpoint },
      select: { id: true, userId: true }
    });
    if (existing && existing.userId !== user.sub) {
      return sendError(reply, 409, "Dieses Gerät ist bereits mit einem anderen Konto verbunden");
    }

    if (existing) {
      await prisma.pushSubscription.update({
        where: { id: existing.id },
        data: { p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth }
      });
    } else {
      await prisma.pushSubscription.create({
        data: {
          userId: user.sub,
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth
        }
      });
    }
    return reply.status(201).send({ ok: true });
  });

  app.delete("/push/subscriptions", async (request, reply) => {
    const parsed = subscriptionSchema.pick({ endpoint: true }).safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Push-Abonnement");
    const user = request.user as { sub: string };
    await prisma.pushSubscription.deleteMany({
      where: { userId: user.sub, endpoint: parsed.data.endpoint }
    });
    return { ok: true };
  });

  app.put("/push/rest-notifications", async (request, reply) => {
    const parsed = scheduleSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Pausen-Benachrichtigung");
    const dueAt = new Date(parsed.data.endsAt);
    const now = Date.now();
    if (dueAt.getTime() < now - 10_000 || dueAt.getTime() > now + 60 * 60 * 1000) {
      return sendError(reply, 400, "Ungültiger Benachrichtigungszeitpunkt");
    }

    const user = request.user as { sub: string };
    const activeWorkout = await prisma.activeWorkout.findFirst({
      where: { id: parsed.data.activeWorkoutId, userId: user.sub },
      select: { id: true }
    });
    if (!activeWorkout) return sendError(reply, 404, "Kein aktives Training gefunden");

    const key = timerKey(parsed.data);
    await prisma.$transaction([
      prisma.restNotification.updateMany({
        where: {
          activeWorkoutId: activeWorkout.id,
          timerKey: { not: key },
          status: { in: ["PENDING", "PROCESSING"] }
        },
        data: { status: "CANCELED" }
      }),
      prisma.restNotification.upsert({
        where: { activeWorkoutId_timerKey: { activeWorkoutId: activeWorkout.id, timerKey: key } },
        create: {
          userId: user.sub,
          activeWorkoutId: activeWorkout.id,
          timerKey: key,
          label: parsed.data.label,
          dueAt
        },
        update: {
          label: parsed.data.label,
          dueAt,
          status: "PENDING",
          attempts: 0,
          lastAttemptAt: null
        }
      })
    ]);
    return { ok: true };
  });

  app.delete("/push/rest-notifications", async (request, reply) => {
    const parsed = cancelSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Pausen-Benachrichtigung");
    const user = request.user as { sub: string };
    await prisma.restNotification.updateMany({
      where: {
        userId: user.sub,
        activeWorkoutId: parsed.data.activeWorkoutId,
        timerKey: timerKey(parsed.data),
        status: { in: ["PENDING", "PROCESSING"] }
      },
      data: { status: "CANCELED" }
    });
    return { ok: true };
  });
}
