import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
delete process.env.OPENROUTER_API_KEY;

const testRun = Date.now();
let app: FastifyInstance;
let prisma: PrismaClient;
let buildServer: () => FastifyInstance;
let createdUserIds: string[] = [];
let counter = 0;
const originalFetch = globalThis.fetch;

async function createUser(emailPrefix = "nutrition") {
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

async function createFood(token: string, name = "Test Reis") {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/nutrition/food-items",
    headers: { authorization: `Bearer ${token}` },
    payload: {
      name,
      caloriesPer100g: 130,
      proteinPer100g: 2.7,
      carbsPer100g: 28,
      fatPer100g: 0.3,
      fiberPer100g: 3.2
    }
  });
  expect(response.statusCode).toBe(201);
  return response.json().foodItem;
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
  globalThis.fetch = originalFetch;
  await prisma.aiUsageLog.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.foodAnalysis.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.mealLog.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.recipe.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.foodItem.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.nutritionProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  createdUserIds = [];
  await app.close();
});

describe("nutrition", () => {
  it("creates food items and returns them in search", async () => {
    const { token } = await createUser();
    const food = await createFood(token);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/nutrition/food-items?query=reis",
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().foodItems.some((item: { id: string }) => item.id === food.id)).toBe(true);
  });

  it("stores meal snapshots and sums the daily summary", async () => {
    const { token } = await createUser();
    const food = await createFood(token);

    const mealResponse = await app.inject({
      method: "POST",
      url: "/api/v1/nutrition/meal-logs",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        loggedAt: "2026-07-07T12:00:00.000Z",
        mealType: "LUNCH",
        items: [{ foodItemId: food.id, amountGrams: 200 }]
      }
    });
    expect(mealResponse.statusCode).toBe(201);
    expect(Math.round(mealResponse.json().mealLog.items[0].calories)).toBe(260);
    expect(Math.round(mealResponse.json().mealLog.items[0].fiberGrams)).toBe(6);

    await prisma.foodItem.update({ where: { id: food.id }, data: { caloriesPer100g: 999, fiberPer100g: 99 } });
    const summaryResponse = await app.inject({
      method: "GET",
      url: "/api/v1/nutrition/summary?date=2026-07-07",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(summaryResponse.statusCode).toBe(200);
    expect(Math.round(summaryResponse.json().totals.calories)).toBe(260);
    expect(Math.round(summaryResponse.json().totals.fiberGrams)).toBe(6);
    expect(Math.round(summaryResponse.json().remaining.fiberGrams)).toBe(24);
  });

  it("creates recipes from owned foods and logs one serving", async () => {
    const { token } = await createUser();
    const food = await createFood(token, "Quark");
    const recipeResponse = await app.inject({
      method: "POST",
      url: "/api/v1/nutrition/recipes",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Quark Bowl",
        servings: 2,
        ingredients: [{ foodItemId: food.id, amountGrams: 300 }]
      }
    });
    expect(recipeResponse.statusCode).toBe(201);
    const recipe = recipeResponse.json().recipe;
    expect(Math.round(recipe.nutrition.perServing.calories)).toBe(195);
    expect(Math.round(recipe.nutrition.perServing.fiberGrams)).toBe(5);

    const mealResponse = await app.inject({
      method: "POST",
      url: "/api/v1/nutrition/meal-logs",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        loggedAt: "2026-07-07T12:00:00.000Z",
        mealType: "SNACK",
        items: [{ recipeId: recipe.id, amountGrams: 1 }]
      }
    });
    expect(mealResponse.statusCode).toBe(201);
    expect(Math.round(mealResponse.json().mealLog.items[0].calories)).toBe(195);
    expect(Math.round(mealResponse.json().mealLog.items[0].fiberGrams)).toBe(5);
  });

  it("imports barcode products from Open Food Facts", async () => {
    const { token } = await createUser();
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      product: {
        product_name: "Protein Joghurt",
        brands: "Testmarke",
        nutriments: {
          "energy-kcal_100g": 90,
          proteins_100g: 10,
          carbohydrates_100g: 6,
          fat_100g: 2
        }
      }
    }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/nutrition/barcode/1234567890123",
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().foodItem.name).toBe("Protein Joghurt");
    expect(response.json().foodItem.source).toBe("OPEN_FOOD_FACTS");
  });

  it("returns 503 for photo analysis when OpenRouter is not configured", async () => {
    const previousKey = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const { token } = await createUser();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/nutrition/analyze-photo",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        imageDataUrl: `data:image/png;base64,${"a".repeat(80)}`,
        mealType: "SNACK"
      }
    });

    if (previousKey) process.env.OPENROUTER_API_KEY = previousKey;
    expect(response.statusCode).toBe(503);
  });

  it("returns 503 for food estimates when OpenRouter is not configured", async () => {
    const { token } = await createUser();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/nutrition/food-items/estimate",
      headers: { authorization: `Bearer ${token}` },
      payload: { query: "Mandelmilch" }
    });

    expect(response.statusCode).toBe(503);
  });

  it("stores token usage from OpenRouter responses", async () => {
    const { user } = await createUser();
    const { recordAiUsage } = await import("../src/modules/nutrition/aiUsage.js");
    await recordAiUsage({
      userId: user.id,
      requestType: "FOOD_TEXT_ESTIMATE",
      provider: "OPENROUTER",
      model: "openai/gpt-4o-mini",
      status: "SUCCESS",
      responseBody: {
        usage: {
          prompt_tokens: 100,
          completion_tokens: 50,
          total_tokens: 150,
          cost: 0.000045
        }
      }
    });
    const usageLog = await prisma.aiUsageLog.findFirst({ where: { userId: user.id, requestType: "FOOD_TEXT_ESTIMATE" } });
    expect(usageLog?.promptTokens).toBe(100);
    expect(usageLog?.completionTokens).toBe(50);
    expect(usageLog?.totalTokens).toBe(150);
    expect(Number(usageLog?.costUsd)).toBe(0.000045);
  });

  it("allows admins to read AI usage analytics", async () => {
    const admin = await createUser("admin-ai");
    const normal = await createUser("normal-ai");
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
    const adminToken = app.jwt.sign({ sub: admin.user.id, email: admin.user.email, role: "ADMIN" });
    await prisma.aiUsageLog.createMany({
      data: [
        {
          userId: normal.user.id,
          requestType: "FOOD_PHOTO_ANALYSIS",
          provider: "OPENROUTER",
          model: "openai/gpt-4o-mini",
          status: "SUCCESS",
          promptTokens: 100,
          completionTokens: 20,
          totalTokens: 120,
          costUsd: 0.000027
        },
        {
          userId: normal.user.id,
          requestType: "FOOD_TEXT_ESTIMATE",
          provider: "OPENROUTER",
          model: "openai/gpt-4o-mini",
          status: "ERROR",
          promptTokens: 50,
          completionTokens: 0,
          totalTokens: 50,
          costUsd: 0.000008,
          errorMessage: "Provider error"
        }
      ]
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/admin/ai-usage?range=all",
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.totals.requestCount).toBe(2);
    expect(body.totals.failedRequestCount).toBe(1);
    expect(body.totals.totalTokens).toBe(170);
    expect(body.totals.averageTotalTokensPerRequest).toBe(85);
    expect(body.topUsers[0].userId).toBe(normal.user.id);

    const deniedResponse = await app.inject({
      method: "GET",
      url: "/api/v1/admin/ai-usage?range=all",
      headers: { authorization: `Bearer ${normal.token}` }
    });
    expect(deniedResponse.statusCode).toBe(403);
  });
});
