import { Prisma, type CardioLog } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const futureToleranceMs = 5 * 60_000;
const postgresIntMax = 2_147_483_647;
const distanceKmMax = 999_999.99;

const distanceKmSchema = z.number()
  .min(0.01)
  .max(distanceKmMax)
  .refine((value) => Number(value.toFixed(2)) === value, "Distanz darf höchstens zwei Nachkommastellen haben");

const performedAtSchema = z.string().datetime().refine(
  (value) => new Date(value).getTime() <= Date.now() + futureToleranceMs,
  "Cardioeinträge dürfen nicht in der Zukunft liegen"
);

export const cardioLogInputSchema = z.object({
  activityType: z.enum(["TREADMILL", "ROWING", "STEPPER", "CYCLING"]),
  performedAt: performedAtSchema,
  durationMinutes: z.number().int().min(1).max(postgresIntMax),
  distanceKm: distanceKmSchema.nullable().optional(),
  caloriesKcal: z.number().int().min(1).max(postgresIntMax).nullable().optional(),
  averageHeartRateBpm: z.number().int().min(30).max(250).nullable().optional(),
  intensityZone: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().trim().nullable().optional()
});

const cardioLogUpdateSchema = cardioLogInputSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0);

export function mapCardioLog<T extends { distanceKm: unknown }>(cardioLog: T) {
  return {
    ...cardioLog,
    distanceKm: cardioLog.distanceKm == null ? null : Number(cardioLog.distanceKm)
  };
}

function notesValue(notes: string | null | undefined) {
  return notes?.trim() || null;
}

function createData(input: z.infer<typeof cardioLogInputSchema>, userId: string): Prisma.CardioLogUncheckedCreateInput {
  return {
    userId,
    activityType: input.activityType,
    performedAt: new Date(input.performedAt),
    durationMinutes: input.durationMinutes,
    distanceKm: input.distanceKm ?? null,
    caloriesKcal: input.caloriesKcal ?? null,
    averageHeartRateBpm: input.averageHeartRateBpm ?? null,
    intensityZone: input.intensityZone ?? null,
    notes: notesValue(input.notes)
  };
}

function updateData(input: z.infer<typeof cardioLogUpdateSchema>): Prisma.CardioLogUncheckedUpdateInput {
  const data: Prisma.CardioLogUncheckedUpdateInput = {};
  if (input.activityType !== undefined) data.activityType = input.activityType;
  if (input.performedAt !== undefined) data.performedAt = new Date(input.performedAt);
  if (input.durationMinutes !== undefined) data.durationMinutes = input.durationMinutes;
  if (Object.prototype.hasOwnProperty.call(input, "distanceKm")) data.distanceKm = input.distanceKm ?? null;
  if (Object.prototype.hasOwnProperty.call(input, "caloriesKcal")) data.caloriesKcal = input.caloriesKcal ?? null;
  if (Object.prototype.hasOwnProperty.call(input, "averageHeartRateBpm")) data.averageHeartRateBpm = input.averageHeartRateBpm ?? null;
  if (Object.prototype.hasOwnProperty.call(input, "intensityZone")) data.intensityZone = input.intensityZone ?? null;
  if (Object.prototype.hasOwnProperty.call(input, "notes")) data.notes = notesValue(input.notes);
  return data;
}

async function ownedCardioLog(id: string, userId: string): Promise<CardioLog | null> {
  return prisma.cardioLog.findFirst({ where: { id, userId } });
}

export async function cardioLogRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/cardio-logs", async (request) => {
    const user = request.user as { sub: string };
    const cardioLogs = await prisma.cardioLog.findMany({
      where: { userId: user.sub },
      orderBy: { performedAt: "desc" }
    });
    return { cardioLogs: cardioLogs.map(mapCardioLog) };
  });

  app.post("/cardio-logs", async (request, reply) => {
    const parsed = cardioLogInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Cardioeintrag");

    const user = request.user as { sub: string };
    const cardioLog = await prisma.cardioLog.create({ data: createData(parsed.data, user.sub) });
    return reply.status(201).send({ cardioLog: mapCardioLog(cardioLog) });
  });

  app.get("/cardio-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const cardioLog = await ownedCardioLog(id, user.sub);
    if (!cardioLog) return sendError(reply, 404, "Cardioeintrag nicht gefunden");
    return { cardioLog: mapCardioLog(cardioLog) };
  });

  app.patch("/cardio-logs/:id", async (request, reply) => {
    const parsed = cardioLogUpdateSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Cardioeintrag");

    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    try {
      const cardioLog = await prisma.cardioLog.update({
        where: { id, userId: user.sub },
        data: updateData(parsed.data)
      });
      return { cardioLog: mapCardioLog(cardioLog) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return sendError(reply, 404, "Cardioeintrag nicht gefunden");
      }
      throw error;
    }
  });

  app.delete("/cardio-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    try {
      await prisma.cardioLog.delete({ where: { id, userId: user.sub } });
      return { ok: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return sendError(reply, 404, "Cardioeintrag nicht gefunden");
      }
      throw error;
    }
  });
}
