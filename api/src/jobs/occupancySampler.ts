import { Prisma } from "@prisma/client";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { millisecondsUntilNextOccupancyCollection, occupancyCollectionSlot } from "./occupancySchedule.js";

const scraperResponseSchema = z.object({
  gymName: z.string().min(1),
  visitorCount: z.number().int().min(0),
  observedAt: z.string().datetime({ offset: true }),
  stale: z.boolean()
});

async function collectOccupancy() {
  const response = await fetch(new URL("/occupancy", env.SCRAPER_INTERNAL_URL), {
    headers: { authorization: `Bearer ${env.SCRAPER_INTERNAL_TOKEN}` },
    signal: AbortSignal.timeout(45_000)
  });
  if (!response.ok) throw new Error(`Scraper request failed with status ${response.status}`);
  const result = scraperResponseSchema.parse(await response.json());
  if (result.gymName !== env.GYM_NAME) throw new Error("Scraper returned an unexpected gym");
  if (result.stale) {
    console.warn("Occupancy scraper returned stale data; sample skipped");
    return;
  }

  const collectedAt = new Date();
  const collectionSlot = occupancyCollectionSlot(collectedAt, env.OCCUPANCY_SAMPLE_INTERVAL_SECONDS);
  const location = await prisma.gymLocation.upsert({
    where: { name: env.GYM_NAME },
    create: { name: env.GYM_NAME, timezone: env.GYM_TIMEZONE },
    update: { timezone: env.GYM_TIMEZONE }
  });

  try {
    await prisma.gymOccupancySample.create({
      data: {
        gymLocationId: location.id,
        visitorCount: result.visitorCount,
        observedAt: new Date(result.observedAt),
        collectedAt,
        collectionSlot
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
    throw error;
  }
}

let collecting = false;
async function runCollection() {
  if (collecting) return;
  collecting = true;
  try {
    await collectOccupancy();
  } catch (error) {
    console.error("Occupancy sampling failed; no sample was written", error);
  } finally {
    collecting = false;
  }
}

let timer: ReturnType<typeof setTimeout>;
function scheduleNextCollection() {
  const delay = millisecondsUntilNextOccupancyCollection(new Date(), env.OCCUPANCY_SAMPLE_INTERVAL_SECONDS);
  timer = setTimeout(async () => {
    await runCollection();
    scheduleNextCollection();
  }, delay);
}

scheduleNextCollection();

async function shutdown() {
  clearTimeout(timer);
  await prisma.$disconnect();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
