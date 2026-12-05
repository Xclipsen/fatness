import { afterEach, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { existsSync, readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";

const envFile = new URL("../../.env", import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
}
if (process.env.FATNESS_HOST_TESTS === "1" && process.env.DATABASE_URL?.includes("@postgres:5432/")) {
  process.env.DATABASE_URL = process.env.DATABASE_URL.replace("@postgres:5432/", "@localhost:55432/");
}

const testRun = Date.now();
let app: FastifyInstance;
let prisma: PrismaClient;
let buildServer: () => FastifyInstance;
let createdUserIds: string[] = [];
let counter = 0;

async function createUser(emailPrefix = "gyms") {
  counter += 1;
  const user = await prisma.user.create({
    data: {
      email: `${emailPrefix}-${testRun}-${counter}@example.test`,
      passwordHash: await bcrypt.hash("password123", 4)
    }
  });
  createdUserIds.push(user.id);
  const token = app.jwt.sign({ sub: user.id, email: user.email, role: user.role });
  return { user, token };
}

async function authGetGyms(token: string) {
  return app.inject({
    method: "GET",
    url: "/api/v1/gyms",
    headers: { authorization: `Bearer ${token}` }
  });
}

async function createOwnedPlan(userId: string) {
  const plan = await prisma.trainingPlan.create({
    data: {
      ownerUserId: userId,
      name: "Testplan",
      days: {
        create: {
          weekday: `day-${counter}-${Date.now()}`,
          title: "Testtag",
          focus: "Test",
          sortOrder: 1,
          exercises: {
            create: {
              name: "Bankdruecken",
              warmupSets: 1,
              warmupReps: 10,
              warmupIntensity: "leicht",
              workingSets: 1,
              repMin: 8,
              repMax: 12,
              category: "heavy",
              sortOrder: 1
            }
          }
        }
      }
    },
    include: { days: { include: { exercises: true } } }
  });
  await prisma.user.update({ where: { id: userId }, data: { activeTrainingPlanId: plan.id } });
  return { plan, day: plan.days[0], exercise: plan.days[0].exercises[0] };
}

async function activateGym(token: string, gymId: string) {
  return app.inject({
    method: "POST",
    url: `/api/v1/gyms/${gymId}/activate`,
    headers: { authorization: `Bearer ${token}` }
  });
}

async function postWorkoutLog(token: string, dayId: string, exerciseId: string, weightKg: number, cardioLogs?: { activityType: string; durationMinutes: number; notes: string | null }[]) {
  return app.inject({
    method: "POST",
    url: "/api/v1/workout-logs",
    headers: { authorization: `Bearer ${token}` },
    payload: {
      workoutDayId: dayId,
      performedAt: new Date().toISOString(),
      durationMinutes: 45,
      notes: null,
      cardioLogs,
      exerciseLogs: [{
        exerciseId,
        substitutionName: null,
        notes: null,
        sets: [{ setType: "working", setNumber: 1, weightKg, reps: 8, rir: 2 }]
      }]
    }
  });
}

beforeEach(async () => {
  if (!prisma || !buildServer) {
    ({ prisma } = await import("../src/db/prisma.js"));
    ({ buildServer } = await import("../src/server.js"));
  }
  app = buildServer();
  await app.ready();
});

afterEach(async () => {
  await prisma.activeWorkout.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.exerciseSetPreset.deleteMany({ where: { gym: { userId: { in: createdUserIds } } } });
  await prisma.workoutLog.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.trainingPlan.deleteMany({ where: { ownerUserId: { in: createdUserIds } } });
  await prisma.user.updateMany({ where: { id: { in: createdUserIds } }, data: { activeGymId: null, activeTrainingPlanId: null } });
  await prisma.gym.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  createdUserIds = [];
  await app.close();
});

describe("gyms", () => {
  it("GET /gyms creates and activates Standard for a new user", async () => {
    const { user, token } = await createUser();

    const response = await authGetGyms(token);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.gyms).toHaveLength(1);
    expect(body.gyms[0].name).toBe("Standard");
    expect(body.activeGymId).toBe(body.gyms[0].id);

    const updatedUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updatedUser?.activeGymId).toBe(body.activeGymId);
  });

  it("creates a new gym without presets and can activate it", async () => {
    const { token } = await createUser();
    await authGetGyms(token);

    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/gyms",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Oma Studio" }
    });
    expect(createResponse.statusCode).toBe(201);
    const createdGym = createResponse.json().gym;
    expect(createdGym.name).toBe("Oma Studio");
    await expect(prisma.exerciseSetPreset.count({ where: { gymId: createdGym.id } })).resolves.toBe(0);

    const activateResponse = await activateGym(token, createdGym.id);
    expect(activateResponse.statusCode).toBe(200);
    expect(activateResponse.json().activeGymId).toBe(createdGym.id);
  });

  it("copies presets from a source gym and clears updatedFromWorkoutLogId", async () => {
    const { user, token } = await createUser();
    const gymsResponse = await authGetGyms(token);
    const sourceGymId = gymsResponse.json().activeGymId;
    const { day, exercise } = await createOwnedPlan(user.id);
    const log = await prisma.workoutLog.create({
      data: { userId: user.id, gymId: sourceGymId, trainingDayId: day.id, performedAt: new Date() }
    });
    await prisma.exerciseSetPreset.create({
      data: {
        gymId: sourceGymId,
        exerciseId: exercise.id,
        setType: "working",
        setNumber: 1,
        weightKg: 60,
        reps: 8,
        rir: 2,
        updatedFromWorkoutLogId: log.id
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/gyms",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Kopie", copyStartValuesFromGymId: sourceGymId }
    });
    expect(response.statusCode).toBe(201);
    const targetGymId = response.json().gym.id;
    const copied = await prisma.exerciseSetPreset.findFirst({ where: { gymId: targetGymId, exerciseId: exercise.id } });
    expect(Number(copied?.weightKg)).toBe(60);
    expect(copied?.updatedFromWorkoutLogId).toBeNull();
  });

  it("returns 404 for activating another user's gym and 409 while a workout is active", async () => {
    const first = await createUser("first");
    const second = await createUser("second");
    const secondGyms = await authGetGyms(second.token);
    const firstGyms = await authGetGyms(first.token);

    const foreignResponse = await activateGym(first.token, secondGyms.json().activeGymId);
    expect(foreignResponse.statusCode).toBe(404);

    const { day } = await createOwnedPlan(first.user.id);
    await prisma.activeWorkout.create({
      data: { userId: first.user.id, gymId: firstGyms.json().activeGymId, trainingDayId: day.id }
    });
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/gyms",
      headers: { authorization: `Bearer ${first.token}` },
      payload: { name: "Blockiert" }
    });
    const blockedResponse = await activateGym(first.token, createResponse.json().gym.id);
    expect(blockedResponse.statusCode).toBe(409);
    expect(blockedResponse.json().error.message).toBe("Beende oder lösche zuerst dein laufendes Training");
  });

  it("stores and reads workout logs only for the active gym", async () => {
    const { user, token } = await createUser();
    const gymsResponse = await authGetGyms(token);
    const standardGymId = gymsResponse.json().activeGymId;
    const { day, exercise } = await createOwnedPlan(user.id);

    await postWorkoutLog(token, day.id, exercise.id, 60);
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/gyms",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Oma Studio" }
    });
    const omaGymId = createResponse.json().gym.id;
    await activateGym(token, omaGymId);
    await postWorkoutLog(token, day.id, exercise.id, 45);

    const omaLogs = await app.inject({ method: "GET", url: "/api/v1/workout-logs", headers: { authorization: `Bearer ${token}` } });
    expect(omaLogs.statusCode).toBe(200);
    expect(omaLogs.json().workoutLogs).toHaveLength(1);
    expect(omaLogs.json().workoutLogs[0].gymId).toBe(omaGymId);

    await activateGym(token, standardGymId);
    const standardLogs = await app.inject({ method: "GET", url: "/api/v1/workout-logs", headers: { authorization: `Bearer ${token}` } });
    expect(standardLogs.json().workoutLogs).toHaveLength(1);
    expect(standardLogs.json().workoutLogs[0].gymId).toBe(standardGymId);

    const other = await createUser("other-sequence");
    await authGetGyms(other.token);
    const otherPlan = await createOwnedPlan(other.user.id);
    await postWorkoutLog(other.token, otherPlan.day.id, otherPlan.exercise.id, 30);

    const sequenceLogs = await app.inject({ method: "GET", url: "/api/v1/workout-logs/sequence", headers: { authorization: `Bearer ${token}` } });
    expect(sequenceLogs.statusCode).toBe(200);
    expect(sequenceLogs.json().workoutLogs).toHaveLength(2);
    expect(sequenceLogs.json().workoutLogs.map((log: { gymId: string }) => log.gymId).sort()).toEqual([omaGymId, standardGymId].sort());
    expect(sequenceLogs.json().workoutLogs.map((log: { gym?: { name?: string } }) => log.gym?.name).sort()).toEqual(["Oma Studio", "Standard"]);
  });

  it("stores and returns cardio logs with workout logs", async () => {
    const { user, token } = await createUser();
    await authGetGyms(token);
    const { day, exercise } = await createOwnedPlan(user.id);

    const createResponse = await postWorkoutLog(token, day.id, exercise.id, 60, [
      { activityType: "Laufband", durationMinutes: 20, notes: "locker" }
    ]);
    expect(createResponse.statusCode).toBe(201);
    expect(createResponse.json().workoutLog.cardioLogs).toHaveLength(1);
    expect(createResponse.json().workoutLog.cardioLogs[0]).toMatchObject({
      activityType: "Laufband",
      durationMinutes: 20,
      notes: "locker",
      sortOrder: 1
    });

    const logsResponse = await app.inject({ method: "GET", url: "/api/v1/workout-logs", headers: { authorization: `Bearer ${token}` } });
    expect(logsResponse.statusCode).toBe(200);
    expect(logsResponse.json().workoutLogs[0].cardioLogs).toHaveLength(1);
    expect(logsResponse.json().workoutLogs[0].cardioLogs[0].activityType).toBe("Laufband");
  });

  it("rejects invalid cardio logs", async () => {
    const { user, token } = await createUser();
    await authGetGyms(token);
    const { day, exercise } = await createOwnedPlan(user.id);

    const response = await postWorkoutLog(token, day.id, exercise.id, 60, [
      { activityType: "", durationMinutes: 0, notes: null }
    ]);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.message).toBe("Ungültiger Trainingseintrag");
  });

  it("upserts presets independently per gym for the same exercise set", async () => {
    const { user, token } = await createUser();
    const gymsResponse = await authGetGyms(token);
    const standardGymId = gymsResponse.json().activeGymId;
    const { day, exercise } = await createOwnedPlan(user.id);

    await postWorkoutLog(token, day.id, exercise.id, 60);
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/gyms",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Oma Studio" }
    });
    const omaGymId = createResponse.json().gym.id;
    await activateGym(token, omaGymId);
    await postWorkoutLog(token, day.id, exercise.id, 45);

    const presets = await prisma.exerciseSetPreset.findMany({
      where: { exerciseId: exercise.id },
      orderBy: { gymId: "asc" }
    });
    expect(presets).toHaveLength(2);
    expect(Number(presets.find((preset) => preset.gymId === standardGymId)?.weightKg)).toBe(60);
    expect(Number(presets.find((preset) => preset.gymId === omaGymId)?.weightKg)).toBe(45);
  });
});
