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

async function createUser(emailPrefix = "security") {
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

async function createOwnedPlan(userId: string) {
  const plan = await prisma.trainingPlan.create({
    data: {
      ownerUserId: userId,
      name: "Security Testplan",
      days: {
        create: {
          weekday: `security-${counter}-${Date.now()}`,
          title: "Security Tag",
          focus: "Test",
          sortOrder: 1,
          exercises: {
            create: {
              name: "Security Exercise",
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
  return { day: plan.days[0], exercise: plan.days[0].exercises[0] };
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

describe("security hardening", () => {
  it("does not reveal whether an email is already registered", async () => {
    const email = `duplicate-${testRun}@example.test`;
    const first = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email, password: "password123" }
    });
    expect(first.statusCode).toBe(201);
    createdUserIds.push(first.json().user.id);

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email, password: "password123" }
    });
    expect(duplicate.statusCode).toBe(400);
    expect(duplicate.json().error.message).toBe("Registrierung fehlgeschlagen");
  });

  it("throttles repeated login attempts", async () => {
    let response;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { identifier: `missing-${testRun}@example.test`, password: "password123" }
      });
    }
    expect(response?.statusCode).toBe(429);
    expect(response?.headers["retry-after"]).toBeDefined();
  });

  it("rejects workout logs that reference another user's exercise", async () => {
    const owner = await createUser("owner");
    const attacker = await createUser("attacker");
    const ownerPlan = await createOwnedPlan(owner.user.id);
    const attackerPlan = await createOwnedPlan(attacker.user.id);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/workout-logs",
      headers: { authorization: `Bearer ${attacker.token}` },
      payload: {
        workoutDayId: attackerPlan.day.id,
        performedAt: new Date().toISOString(),
        durationMinutes: 45,
        notes: null,
        exerciseLogs: [{
          exerciseId: ownerPlan.exercise.id,
          substitutionName: null,
          notes: null,
          sets: [{ setType: "working", setNumber: 1, weightKg: 80, reps: 8, rir: 2 }]
        }]
      }
    });

    expect(response.statusCode).toBe(403);
  });

  it("rejects oversized active workout drafts", async () => {
    const { user, token } = await createUser("draft");
    const { day } = await createOwnedPlan(user.id);
    const startResponse = await app.inject({
      method: "POST",
      url: "/api/v1/active-workout/start",
      headers: { authorization: `Bearer ${token}` },
      payload: { trainingDayId: day.id }
    });
    expect(startResponse.statusCode).toBe(201);

    const sets = Object.fromEntries(
      Array.from({ length: 101 }, (_, index) => [
        `set-${index}`,
        { setType: "working", setNumber: 1, weightKg: 80, reps: 8, rir: 2 }
      ])
    );
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/active-workout",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        draft: {
          sets,
          completedSetKeys: [],
          completedExerciseKeys: []
        }
      }
    });

    expect(response.statusCode).toBe(400);
  });
});
