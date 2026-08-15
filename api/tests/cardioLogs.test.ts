import { Prisma } from "@prisma/client";
import Fastify from "fastify";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn()
}));

vi.mock("../src/db/prisma.js", () => ({
  prisma: { cardioLog: mocks }
}));

vi.mock("../src/middleware/authRequired.js", () => ({
  authRequired: async (request: { user?: { sub: string } }) => {
    request.user = { sub: "owner-user" };
  }
}));

import { cardioLogInputSchema, cardioLogRoutes, mapCardioLog } from "../src/modules/cardioLogs/routes.js";

const postgresIntMax = 2_147_483_647;
const validInput = {
  activityType: "TREADMILL" as const,
  performedAt: "2024-01-01T12:00:00.000Z",
  durationMinutes: 30,
  distanceKm: 5.25,
  caloriesKcal: 350,
  averageHeartRateBpm: 145,
  intensityZone: 3,
  notes: "Locker"
};

function storedLog(overrides: Record<string, unknown> = {}) {
  return {
    id: "cardio-1",
    userId: "owner-user",
    activityType: "TREADMILL",
    performedAt: new Date(validInput.performedAt),
    durationMinutes: 30,
    distanceKm: { toString: () => "5.25" },
    caloriesKcal: 350,
    averageHeartRateBpm: 145,
    intensityZone: 3,
    notes: "Locker",
    createdAt: new Date("2024-01-01T13:00:00.000Z"),
    updatedAt: new Date("2024-01-01T13:00:00.000Z"),
    ...overrides
  };
}

function prismaNotFoundError() {
  return new Prisma.PrismaClientKnownRequestError("Record not found", {
    code: "P2025",
    clientVersion: "test"
  });
}

async function buildApp() {
  const app = Fastify();
  await app.register(cardioLogRoutes);
  return app;
}

describe("cardio log validation", () => {
  it("accepts all supported activities and nullable optional values", () => {
    for (const activityType of ["TREADMILL", "ROWING", "STEPPER", "CYCLING"] as const) {
      expect(cardioLogInputSchema.safeParse({
        ...validInput,
        activityType,
        distanceKm: null,
        caloriesKcal: null,
        averageHeartRateBpm: null,
        intensityZone: null,
        notes: null
      }).success).toBe(true);
    }
  });

  it("accepts the PostgreSQL integer and Decimal boundaries", () => {
    expect(cardioLogInputSchema.safeParse({
      ...validInput,
      durationMinutes: postgresIntMax,
      distanceKm: 0.01,
      caloriesKcal: postgresIntMax
    }).success).toBe(true);
    expect(cardioLogInputSchema.safeParse({ ...validInput, distanceKm: 999_999.99 }).success).toBe(true);
  });

  it("rejects unknown activities and missing required fields", () => {
    expect(cardioLogInputSchema.safeParse({ ...validInput, activityType: "SWIMMING" }).success).toBe(false);
    expect(cardioLogInputSchema.safeParse({ performedAt: validInput.performedAt, durationMinutes: 30 }).success).toBe(false);
  });

  it.each([
    ["durationMinutes", 0],
    ["durationMinutes", 1.5],
    ["durationMinutes", postgresIntMax + 1],
    ["distanceKm", 0],
    ["distanceKm", 0.001],
    ["distanceKm", 12.345],
    ["distanceKm", 1_000_000],
    ["caloriesKcal", -1],
    ["caloriesKcal", 1.5],
    ["caloriesKcal", postgresIntMax + 1],
    ["averageHeartRateBpm", 29],
    ["averageHeartRateBpm", 251],
    ["intensityZone", 0],
    ["intensityZone", 6]
  ])("rejects invalid %s value %s before it reaches Prisma", (field, value) => {
    expect(cardioLogInputSchema.safeParse({ ...validInput, [field]: value }).success).toBe(false);
  });

  it("rejects entries too far in the future", () => {
    const performedAt = new Date(Date.now() + 10 * 60_000).toISOString();
    expect(cardioLogInputSchema.safeParse({ ...validInput, performedAt }).success).toBe(false);
  });
});

describe("cardio log response mapping", () => {
  it("maps Decimal distance to a JSON number while preserving null", () => {
    expect(mapCardioLog({ id: "one", distanceKm: { toString: () => "12.75" } }).distanceKm).toBe(12.75);
    expect(mapCardioLog({ id: "two", distanceKm: null }).distanceKm).toBeNull();
  });
});

describe("cardio log routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue(null);
    mocks.findMany.mockResolvedValue([]);
    mocks.create.mockResolvedValue(storedLog());
    mocks.update.mockResolvedValue(storedLog());
    mocks.delete.mockResolvedValue(storedLog());
  });

  it("lists only the authenticated user's logs newest first and maps the response", async () => {
    mocks.findMany.mockResolvedValue([
      storedLog({ id: "newer", distanceKm: { toString: () => "12.75" } }),
      storedLog({ id: "older", distanceKm: null })
    ]);
    const app = await buildApp();

    const response = await app.inject({ method: "GET", url: "/cardio-logs" });

    expect(response.statusCode).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { userId: "owner-user" },
      orderBy: { performedAt: "desc" }
    });
    expect(response.json()).toMatchObject({
      cardioLogs: [
        { id: "newer", userId: "owner-user", distanceKm: 12.75 },
        { id: "older", userId: "owner-user", distanceKm: null }
      ]
    });
    await app.close();
  });

  it("creates a log for the authenticated user and normalizes omitted or blank optionals", async () => {
    mocks.create.mockImplementation(async ({ data }) => storedLog({
      ...data,
      distanceKm: null,
      caloriesKcal: null,
      averageHeartRateBpm: null,
      intensityZone: null,
      notes: null
    }));
    const app = await buildApp();

    const response = await app.inject({
      method: "POST",
      url: "/cardio-logs",
      payload: {
        activityType: "ROWING",
        performedAt: validInput.performedAt,
        durationMinutes: 42,
        notes: "   "
      }
    });

    expect(response.statusCode).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        userId: "owner-user",
        activityType: "ROWING",
        performedAt: new Date(validInput.performedAt),
        durationMinutes: 42,
        distanceKm: null,
        caloriesKcal: null,
        averageHeartRateBpm: null,
        intensityZone: null,
        notes: null
      }
    });
    expect(response.json()).toMatchObject({
      cardioLog: {
        id: "cardio-1",
        userId: "owner-user",
        activityType: "ROWING",
        performedAt: validInput.performedAt,
        durationMinutes: 42,
        distanceKm: null,
        caloriesKcal: null,
        averageHeartRateBpm: null,
        intensityZone: null,
        notes: null
      }
    });
    await app.close();
  });

  it("rejects database-overflowing input with 400 without calling Prisma", async () => {
    const app = await buildApp();

    const response = await app.inject({
      method: "POST",
      url: "/cardio-logs",
      payload: { ...validInput, distanceKm: 1_000_000 }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: { message: "Ungültiger Cardioeintrag" } });
    expect(mocks.create).not.toHaveBeenCalled();
    await app.close();
  });

  it("gets only an owned log and returns the public response shape", async () => {
    mocks.findFirst.mockResolvedValue(storedLog({ distanceKm: { toString: () => "7.50" } }));
    const app = await buildApp();

    const response = await app.inject({ method: "GET", url: "/cardio-logs/cardio-1" });

    expect(response.statusCode).toBe(200);
    expect(mocks.findFirst).toHaveBeenCalledWith({ where: { id: "cardio-1", userId: "owner-user" } });
    expect(response.json()).toEqual({
      cardioLog: {
        id: "cardio-1",
        userId: "owner-user",
        activityType: "TREADMILL",
        performedAt: validInput.performedAt,
        durationMinutes: 30,
        distanceKm: 7.5,
        caloriesKcal: 350,
        averageHeartRateBpm: 145,
        intensityZone: 3,
        notes: "Locker",
        createdAt: "2024-01-01T13:00:00.000Z",
        updatedAt: "2024-01-01T13:00:00.000Z"
      }
    });
    await app.close();
  });

  it("does not expose another user's entry", async () => {
    const app = await buildApp();

    const response = await app.inject({ method: "GET", url: "/cardio-logs/foreign-id" });

    expect(response.statusCode).toBe(404);
    expect(mocks.findFirst).toHaveBeenCalledWith({ where: { id: "foreign-id", userId: "owner-user" } });
    await app.close();
  });

  it("updates an owned log atomically and normalizes explicit nulls and blank notes", async () => {
    mocks.update.mockResolvedValue(storedLog({ distanceKm: null, caloriesKcal: null, notes: null }));
    const app = await buildApp();

    const response = await app.inject({
      method: "PATCH",
      url: "/cardio-logs/cardio-1",
      payload: { distanceKm: null, caloriesKcal: null, notes: "   " }
    });

    expect(response.statusCode).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "cardio-1", userId: "owner-user" },
      data: { distanceKm: null, caloriesKcal: null, notes: null }
    });
    expect(response.json()).toMatchObject({
      cardioLog: { id: "cardio-1", distanceKm: null, caloriesKcal: null, notes: null }
    });
    await app.close();
  });

  it("rejects an empty update", async () => {
    const app = await buildApp();

    const response = await app.inject({ method: "PATCH", url: "/cardio-logs/cardio-1", payload: {} });

    expect(response.statusCode).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    await app.close();
  });

  it("returns the same 404 when an atomic update loses a race or targets another user", async () => {
    mocks.update.mockRejectedValue(prismaNotFoundError());
    const app = await buildApp();

    const response = await app.inject({
      method: "PATCH",
      url: "/cardio-logs/foreign-or-deleted-id",
      payload: { durationMinutes: 45 }
    });

    expect(response.statusCode).toBe(404);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "foreign-or-deleted-id", userId: "owner-user" },
      data: { durationMinutes: 45 }
    });
    expect(mocks.findFirst).not.toHaveBeenCalled();
    await app.close();
  });

  it("deletes an owned log atomically", async () => {
    const app = await buildApp();

    const response = await app.inject({ method: "DELETE", url: "/cardio-logs/cardio-1" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
    expect(mocks.delete).toHaveBeenCalledWith({ where: { id: "cardio-1", userId: "owner-user" } });
    expect(mocks.findFirst).not.toHaveBeenCalled();
    await app.close();
  });

  it("returns the same 404 when an atomic delete loses a race or targets another user", async () => {
    mocks.delete.mockRejectedValue(prismaNotFoundError());
    const app = await buildApp();

    const response = await app.inject({ method: "DELETE", url: "/cardio-logs/foreign-or-deleted-id" });

    expect(response.statusCode).toBe(404);
    expect(mocks.delete).toHaveBeenCalledWith({
      where: { id: "foreign-or-deleted-id", userId: "owner-user" }
    });
    expect(mocks.findFirst).not.toHaveBeenCalled();
    await app.close();
  });
});
