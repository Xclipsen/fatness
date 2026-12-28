import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import Fastify from "fastify";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { authRoutes } from "./modules/auth/routes.js";
import { activeWorkoutRoutes } from "./modules/activeWorkout/routes.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { cardioLogRoutes } from "./modules/cardioLogs/routes.js";
import { progressionRoutes } from "./modules/progression/routes.js";
import { progressRoutes } from "./modules/progress/routes.js";
import { occupancyNowRoutes } from "./modules/occupancy/nowRoutes.js";
import { occupancyRoutes } from "./modules/occupancy/routes.js";
import { pushRoutes } from "./modules/push/routes.js";
import { trainingPlanRoutes } from "./modules/trainingPlan/routes.js";
import { trainingScheduleRoutes } from "./modules/trainingSchedule/routes.js";
import { workoutLogRoutes } from "./modules/workoutLogs/routes.js";
import { startRestNotificationWorker } from "./jobs/restNotificationWorker.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; email: string; role?: "USER" | "ADMIN"; version: number };
    user: { sub: string; email: string; role?: "USER" | "ADMIN"; version: number };
  }
}

export function buildServer() {
  const app = Fastify({ logger: true });

  app.register(cors, { origin: true });
  app.register(jwt, { secret: env.JWT_SECRET });

  app.get("/health", async () => ({ ok: true }));

  app.register(
    async (api) => {
      api.register(authRoutes);
      api.register(activeWorkoutRoutes);
      api.register(adminRoutes);
      api.register(cardioLogRoutes);
      api.register(trainingPlanRoutes);
      api.register(workoutLogRoutes);
      api.register(progressionRoutes);
      api.register(progressRoutes);
      api.register(trainingScheduleRoutes);
      api.register(occupancyRoutes);
      api.register(occupancyNowRoutes);
      api.register(pushRoutes);
    },
    { prefix: "/api/v1" }
  );

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  return app;
}

const app = buildServer();

app.listen({ host: "0.0.0.0", port: env.API_PORT })
  .then(() => startRestNotificationWorker(app.log))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });
