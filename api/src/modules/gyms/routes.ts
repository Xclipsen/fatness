import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { ensureActiveGym, mapGym } from "./helper.js";

const gymNameSchema = z.string().trim().min(1).max(60);

const createGymSchema = z.object({
  name: gymNameSchema,
  copyStartValuesFromGymId: z.string().uuid().nullable().optional()
});

const updateGymSchema = z.object({
  name: gymNameSchema
});

function isUniqueConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function gymRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/gyms", async (request) => {
    const user = request.user as { sub: string };
    const activeGym = await ensureActiveGym(user.sub);
    const gyms = await prisma.gym.findMany({
      where: { userId: user.sub },
      orderBy: { createdAt: "asc" }
    });
    return { activeGymId: activeGym.id, gyms: gyms.map(mapGym) };
  });

  app.post("/gyms", async (request, reply) => {
    const parsed = createGymSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Studio");

    const user = request.user as { sub: string };
    const sourceGymId = parsed.data.copyStartValuesFromGymId ?? null;

    const result = await prisma.$transaction(async (tx) => {
      if (sourceGymId) {
        const source = await tx.gym.findFirst({ where: { id: sourceGymId, userId: user.sub } });
        if (!source) return null;
      }

      const gym = await tx.gym.create({
        data: { userId: user.sub, name: parsed.data.name }
      });

      if (sourceGymId) {
        const presets = await tx.exerciseSetPreset.findMany({
          where: { gymId: sourceGymId },
          select: {
            exerciseId: true,
            setType: true,
            setNumber: true,
            weightKg: true,
            reps: true,
            rir: true
          }
        });

        if (presets.length > 0) {
          await tx.exerciseSetPreset.createMany({
            data: presets.map((preset) => ({
              gymId: gym.id,
              exerciseId: preset.exerciseId,
              setType: preset.setType,
              setNumber: preset.setNumber,
              weightKg: preset.weightKg,
              reps: preset.reps,
              rir: preset.rir,
              updatedFromWorkoutLogId: null
            }))
          });
        }
      }

      return gym;
    }).catch((error) => {
      if (isUniqueConflict(error)) return "duplicate" as const;
      throw error;
    });

    if (result === "duplicate") return sendError(reply, 409, "Ein Studio mit diesem Namen existiert bereits");
    if (!result) return sendError(reply, 404, "Quell-Studio nicht gefunden");
    return reply.status(201).send({ gym: mapGym(result) });
  });

  app.patch("/gyms/:gymId", async (request, reply) => {
    const parsed = updateGymSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiger Studioname");

    const user = request.user as { sub: string };
    const { gymId } = request.params as { gymId: string };
    const existing = await prisma.gym.findFirst({ where: { id: gymId, userId: user.sub } });
    if (!existing) return sendError(reply, 404, "Studio nicht gefunden");

    const gym = await prisma.gym.update({
      where: { id: gymId },
      data: { name: parsed.data.name }
    }).catch((error) => {
      if (isUniqueConflict(error)) return null;
      throw error;
    });
    if (!gym) return sendError(reply, 409, "Ein Studio mit diesem Namen existiert bereits");
    return { gym: mapGym(gym) };
  });

  app.post("/gyms/:gymId/activate", async (request, reply) => {
    const user = request.user as { sub: string };
    const { gymId } = request.params as { gymId: string };
    const gym = await prisma.gym.findFirst({ where: { id: gymId, userId: user.sub } });
    if (!gym) return sendError(reply, 404, "Studio nicht gefunden");

    const activeWorkout = await prisma.activeWorkout.findUnique({ where: { userId: user.sub } });
    if (activeWorkout) return sendError(reply, 409, "Beende oder lösche zuerst dein laufendes Training");

    await prisma.user.update({ where: { id: user.sub }, data: { activeGymId: gym.id } });
    return { activeGymId: gym.id, gym: mapGym(gym) };
  });
}
