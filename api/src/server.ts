import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import Fastify from "fastify";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { authRoutes } from "./modules/auth/routes.js";
import { activeWorkoutRoutes } from "./modules/activeWorkout/routes.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { progressionRoutes } from "./modules/progression/routes.js";
import { trainingPlanRoutes } from "./modules/trainingPlan/routes.js";
import { workoutLogRoutes } from "./modules/workoutLogs/routes.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; email: string; role?: "USER" | "ADMIN" };
    user: { sub: string; email: string; role?: "USER" | "ADMIN" };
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

const app = buildServer();

app.listen({ host: "0.0.0.0", port: env.API_PORT }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
