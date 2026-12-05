import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import Fastify from "fastify";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { authRoutes } from "./modules/auth/routes.js";
import { activeWorkoutRoutes } from "./modules/activeWorkout/routes.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { gymRoutes } from "./modules/gyms/routes.js";
import { nutritionRoutes } from "./modules/nutrition/routes.js";
import { progressionRoutes } from "./modules/progression/routes.js";
import { trainingPlanRoutes } from "./modules/trainingPlan/routes.js";
import { workoutLogRoutes } from "./modules/workoutLogs/routes.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; email: string; username?: string; role?: "USER" | "ADMIN" };
    user: { sub: string; email: string; username?: string; role?: "USER" | "ADMIN" };
  }
}

export function buildServer() {
  const app = Fastify({ logger: true, bodyLimit: 1280 * 1024 });

  const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean);
  app.register(cors, { origin: allowedOrigins });
  app.register(jwt, { secret: env.JWT_SECRET });

  app.get("/health", async () => ({ ok: true }));

  app.register(
    async (api) => {
      api.register(authRoutes);
      api.register(activeWorkoutRoutes);
      api.register(adminRoutes);
      api.register(gymRoutes);
      api.register(nutritionRoutes);
      api.register(trainingPlanRoutes);
      api.register(workoutLogRoutes);
      api.register(progressionRoutes);
    },
    { prefix: "/api/v1" }
  );

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  return app;
}

if (process.env.NODE_ENV !== "test" && process.env.VITEST !== "true") {
  const app = buildServer();

  app.listen({ host: "0.0.0.0", port: env.API_PORT }).catch((error) => {
    app.log.error(error);
    process.exit(1);
  });
}
