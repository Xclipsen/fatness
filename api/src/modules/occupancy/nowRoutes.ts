import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { sendError } from "../../utils/errors.js";
import { usualOccupancy } from "./usual.js";

const USUAL_WEEKS = 8;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function isReader(authorization: string | undefined, token: string | undefined) {
  if (!token || !authorization) return false;
  return timingSafeEqual(digest(authorization), digest(`Bearer ${token}`));
}

/** For other services of the same owner: read-only, with a token of its own instead of a user session. */
export async function occupancyNowRoutes(app: FastifyInstance) {
  app.get("/occupancy/now", async (request, reply) => {
    if (!isReader(request.headers.authorization, env.OCCUPANCY_READ_TOKEN)) {
      return sendError(reply, 401, "Zugriffsschlüssel fehlt oder ist ungültig");
    }

    const location = await prisma.gymLocation.findUnique({ where: { name: env.GYM_NAME } });
    if (!location) return sendError(reply, 404, "Studio nicht gefunden");

    const now = new Date();
    const samples = await prisma.gymOccupancySample.findMany({
      where: { gymLocationId: location.id, observedAt: { gte: new Date(now.getTime() - USUAL_WEEKS * 7 * 86_400_000), lte: now } },
      select: { observedAt: true, visitorCount: true },
      orderBy: { observedAt: "asc" }
    });
    const latest = samples.at(-1);
    return reply.header("cache-control", "no-store").send({
      gym: { name: location.name, timezone: location.timezone },
      current: latest ? { visitorCount: latest.visitorCount, observedAt: latest.observedAt.toISOString() } : null,
      usual: usualOccupancy(samples, location.timezone, now)
    });
  });
}
