import type { FastifyBaseLogger } from "fastify";
import webpush, { WebPushError } from "web-push";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";

const POLL_INTERVAL_MS = 1_000;
const RETRY_DELAY_MS = 10_000;
const MAX_ATTEMPTS = 3;

async function deliverDueNotifications(logger: FastifyBaseLogger) {
  const now = new Date();
  await prisma.restNotification.updateMany({
    where: {
      status: "PROCESSING",
      lastAttemptAt: { lt: new Date(now.getTime() - 60_000) }
    },
    data: { status: "PENDING" }
  });

  const due = await prisma.restNotification.findMany({
    where: {
      status: "PENDING",
      dueAt: { lte: now },
      OR: [
        { lastAttemptAt: null },
        { lastAttemptAt: { lte: new Date(now.getTime() - RETRY_DELAY_MS) } }
      ]
    },
    orderBy: { dueAt: "asc" },
    take: 20
  });

  for (const notification of due) {
    const claimed = await prisma.restNotification.updateMany({
      where: { id: notification.id, status: "PENDING" },
      data: { status: "PROCESSING", attempts: { increment: 1 }, lastAttemptAt: now }
    });
    if (claimed.count === 0) continue;

    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId: notification.userId }
    });
    let retry = false;
    const payload = JSON.stringify({
      title: "Pause fertig",
      body: notification.label,
      tag: `rest-${notification.id}`,
      url: "/log"
    });

    for (const subscription of subscriptions) {
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth }
        }, payload, { TTL: 60 });
      } catch (error) {
        if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
          await prisma.pushSubscription.delete({ where: { id: subscription.id } });
          continue;
        }
        retry = true;
        logger.error({ err: error, notificationId: notification.id }, "Rest push delivery failed");
      }
    }

    const status = retry && notification.attempts + 1 < MAX_ATTEMPTS ? "PENDING" : "SENT";
    await prisma.restNotification.updateMany({
      where: { id: notification.id, status: "PROCESSING" },
      data: { status }
    });
  }
}

export function startRestNotificationWorker(logger: FastifyBaseLogger) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    logger.warn("VAPID keys are missing; rest push notifications are disabled");
    return;
  }

  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await deliverDueNotifications(logger);
    } catch (error) {
      logger.error({ err: error }, "Rest notification worker failed");
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void run(), POLL_INTERVAL_MS);
  timer.unref();
  void run();
}
