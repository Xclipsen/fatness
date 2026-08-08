import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { env } from "../../config/env.js";
import { aggregateHistoricalOccupancy } from "./aggregation.js";

const rangeSchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional()
});

const statisticsSchema = rangeSchema.extend({
  bucketMinutes: z.coerce.number().int().min(5).max(120).refine((value) => 1440 % value === 0).default(30)
});

function parseRange(
  query: unknown,
  defaultDays: number,
  maximumDays: number,
  reply: FastifyReply,
  schema: typeof rangeSchema | typeof statisticsSchema = rangeSchema
) {
  const parsed = schema.safeParse(query);
  if (!parsed.success) {
    sendError(reply, 400, "Ungültiger Zeitraum");
    return null;
  }

  const to = parsed.data.to ? new Date(parsed.data.to) : new Date();
  const from = parsed.data.from ? new Date(parsed.data.from) : new Date(to.getTime() - defaultDays * 86_400_000);
  if (from >= to || to.getTime() - from.getTime() > maximumDays * 86_400_000) {
    sendError(reply, 400, "Ungültiger Zeitraum");
    return null;
  }
  return { from, to, parsed: parsed.data };
}

function serializeSample(sample: { id: string; visitorCount: number; observedAt: Date; collectedAt: Date }) {
  return {
    id: sample.id,
    visitorCount: sample.visitorCount,
    observedAt: sample.observedAt.toISOString(),
    collectedAt: sample.collectedAt.toISOString()
  };
}

export async function occupancyRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/occupancy/current", async (_request, reply) => {
    const location = await prisma.gymLocation.findUnique({
      where: { name: env.GYM_NAME },
      include: { samples: { orderBy: { observedAt: "desc" }, take: 1 } }
    });
    if (!location) return sendError(reply, 404, "Studio nicht gefunden");

    return {
      gym: { id: location.id, name: location.name, timezone: location.timezone },
      current: location.samples[0] ? serializeSample(location.samples[0]) : null
    };
  });

  app.get("/occupancy/history", async (request, reply) => {
    const range = parseRange(request.query, 1, 31, reply);
    if (!range) return;
    const location = await prisma.gymLocation.findUnique({ where: { name: env.GYM_NAME } });
    if (!location) return sendError(reply, 404, "Studio nicht gefunden");

    const samples = await prisma.gymOccupancySample.findMany({
      where: { gymLocationId: location.id, observedAt: { gte: range.from, lt: range.to } },
      orderBy: { observedAt: "asc" },
      take: 10_000
    });
    return {
      gym: { id: location.id, name: location.name, timezone: location.timezone },
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      observations: samples.map(serializeSample)
    };
  });

  app.get("/occupancy/statistics", async (request, reply) => {
    const range = parseRange(request.query, 28, 366, reply, statisticsSchema);
    if (!range) return;
    const location = await prisma.gymLocation.findUnique({ where: { name: env.GYM_NAME } });
    if (!location) return sendError(reply, 404, "Studio nicht gefunden");

    const samples = await prisma.gymOccupancySample.findMany({
      where: { gymLocationId: location.id, observedAt: { gte: range.from, lt: range.to } },
      orderBy: { observedAt: "asc" },
      take: 110_000
    });
    const bucketMinutes = "bucketMinutes" in range.parsed && typeof range.parsed.bucketMinutes === "number"
      ? range.parsed.bucketMinutes
      : 30;
    return {
      gym: { id: location.id, name: location.name, timezone: location.timezone },
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      observedHistory: samples.map(serializeSample),
      historicalAggregate: {
        timezone: location.timezone,
        bucketMinutes,
        buckets: aggregateHistoricalOccupancy(samples, location.timezone, bucketMinutes)
      }
    };
  });
}
