import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { recordAiUsage } from "./aiUsage.js";
import { canonicalFoodName, normalizeFoodQuery } from "./foodNormalization.js";
import { fetchOpenFoodFactsProduct } from "./openFoodFacts.js";
import { aiNutritionResultSchema, analyzeFoodImage, analyzeNutritionGoals, estimateFoodItem } from "./openRouter.js";

const mealTypes = ["BREAKFAST", "LUNCH", "DINNER", "SNACK", "PRE_WORKOUT", "POST_WORKOUT"] as const;
const mealTypeSchema = z.enum(mealTypes);
const macroNumber = z.number().nonnegative().max(10000);
const nullableMacroNumber = macroNumber.nullable().optional();

const mealLogInclude = {
  items: {
    orderBy: { sortOrder: "asc" as const },
    include: { foodItem: true, recipe: true }
  }
};

const recipeInclude = {
  ingredients: {
    orderBy: { sortOrder: "asc" as const },
    include: { foodItem: true }
  }
};

const foodItemInputSchema = z.object({
  name: z.string().trim().min(1).max(140),
  brand: z.string().trim().max(120).nullable().optional(),
  barcode: z.string().trim().max(32).nullable().optional(),
  caloriesPer100g: macroNumber,
  proteinPer100g: macroNumber,
  carbsPer100g: macroNumber,
  fatPer100g: macroNumber,
  fiberPer100g: nullableMacroNumber,
  sugarPer100g: nullableMacroNumber,
  saltPer100g: nullableMacroNumber
});

const foodEstimateInputSchema = z.object({
  query: z.string().trim().min(2).max(180)
});

const textMealInputSchema = z.object({
  text: z.string().trim().min(3).max(800)
});

const profileInputSchema = z.object({
  dailyCaloriesTarget: z.number().int().min(800).max(10000),
  proteinGramsTarget: z.number().int().min(0).max(1000),
  carbsGramsTarget: z.number().int().min(0).max(1500),
  fatGramsTarget: z.number().int().min(0).max(1000),
  fiberGramsTarget: z.number().int().min(0).max(200),
  waterMlTarget: z.number().int().min(0).max(10000).optional(),
  goalType: z.enum(["Cut", "Maintain", "Lean Bulk", "Bulk", "Custom"]).optional(),
  isAiOptimized: z.boolean().optional(),
  bodyWeightGoalKg: z.number().min(30).max(250).nullable().optional(),
  targetTimeframeWeeks: z.number().int().min(1).max(104).nullable().optional()
});

const nutritionGoalSetupSchema = z.object({
  age: z.number().int().min(13).max(100),
  gender: z.enum(["male", "female", "diverse"]),
  heightCm: z.number().min(100).max(230),
  weightKg: z.number().min(30).max(250),
  activityLevel: z.enum(["low", "moderate", "high", "athlete"]),
  trainingFrequency: z.number().int().min(0).max(14),
  goalType: z.enum(["Cut", "Maintain", "Lean Bulk", "Bulk"]),
  targetWeightKg: z.number().min(30).max(250).nullable().optional(),
  timeframeWeeks: z.number().int().min(1).max(104).nullable().optional()
});

const applyGoalSetupSchema = z.object({
  onboarding: nutritionGoalSetupSchema,
  recommendation: z.object({
    maintenanceCalories: z.number().int().min(800).max(10000).optional().nullable(),
    dailyCaloriesTarget: z.number().int().min(800).max(10000),
    proteinGramsTarget: z.number().int().min(0).max(1000),
    carbsGramsTarget: z.number().int().min(0).max(1500),
    fatGramsTarget: z.number().int().min(0).max(1000),
    fiberGramsTarget: z.number().int().min(0).max(200).default(30),
    explanation: z.string().trim().max(600).optional().nullable(),
    source: z.enum(["AI", "FALLBACK", "CUSTOM"]).default("AI"),
    confidence: z.enum(["HIGH", "MEDIUM", "LOW"]).optional().nullable()
  }),
  isAiOptimized: z.boolean().default(true)
});

const recipeInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  servings: z.number().int().positive().max(100),
  notes: z.string().trim().max(1000).nullable().optional(),
  ingredients: z.array(z.object({
    foodItemId: z.string().uuid(),
    amountGrams: z.number().positive().max(10000)
  })).min(1).max(60)
});

const mealLogItemInputSchema = z.object({
  foodItemId: z.string().uuid().nullable().optional(),
  recipeId: z.string().uuid().nullable().optional(),
  displayName: z.string().trim().min(1).max(140).optional(),
  amountGrams: z.number().positive().max(10000),
  calories: macroNumber.optional(),
  proteinGrams: macroNumber.optional(),
  carbsGrams: macroNumber.optional(),
  fatGrams: macroNumber.optional(),
  fiberGrams: macroNumber.optional(),
  source: z.enum(["MANUAL", "BARCODE", "AI_PHOTO", "RECIPE"]).default("MANUAL"),
  confidence: z.number().min(0).max(1).nullable().optional()
});

const mealLogInputSchema = z.object({
  loggedAt: z.string().datetime(),
  mealType: mealTypeSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(mealLogItemInputSchema).min(1).max(50)
});

const analyzePhotoSchema = z.object({
  imageDataUrl: z.string().min(50).max(1_000_000),
  mealType: mealTypeSchema.optional()
});

const confirmAnalysisSchema = z.object({
  loggedAt: z.string().datetime().optional(),
  mealType: mealTypeSchema.default("SNACK"),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    estimatedAmountGrams: z.number().positive().max(10000),
    calories: macroNumber,
    proteinGrams: macroNumber,
    carbsGrams: macroNumber,
    fatGrams: macroNumber,
    confidence: z.number().min(0).max(1).nullable().optional()
  })).min(1).max(20)
});

function toNumber(value: Prisma.Decimal | number | string | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value);
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function roundInt(value: number) {
  return Math.round(value);
}

function scalePer100(value: Prisma.Decimal | number | string, grams: number) {
  return round(Number(value) * grams / 100);
}

function dayRange(date: string) {
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

function previousDays(date: string, days: number) {
  const end = new Date(`${date}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days);
  return { start, end };
}

function emptyTotals() {
  return { calories: 0, proteinGrams: 0, carbsGrams: 0, fatGrams: 0, fiberGrams: 0 };
}

function addTotals<T extends ReturnType<typeof emptyTotals>>(sum: T, item: {
  calories: Prisma.Decimal | number;
  proteinGrams: Prisma.Decimal | number;
  carbsGrams: Prisma.Decimal | number;
  fatGrams: Prisma.Decimal | number;
  fiberGrams?: Prisma.Decimal | number | null;
}) {
  sum.calories += Number(item.calories);
  sum.proteinGrams += Number(item.proteinGrams);
  sum.carbsGrams += Number(item.carbsGrams);
  sum.fatGrams += Number(item.fatGrams);
  sum.fiberGrams += Number(item.fiberGrams ?? 0);
  return sum;
}

function finalizeTotals(totals: ReturnType<typeof emptyTotals>) {
  return {
    calories: round(totals.calories),
    proteinGrams: round(totals.proteinGrams),
    carbsGrams: round(totals.carbsGrams),
    fatGrams: round(totals.fatGrams),
    fiberGrams: round(totals.fiberGrams)
  };
}

function fallbackGoalRecommendation(input: z.infer<typeof nutritionGoalSetupSchema>) {
  const genderOffset = input.gender === "female" ? -161 : input.gender === "male" ? 5 : -78;
  const activityFactor = { low: 1.35, moderate: 1.55, high: 1.72, athlete: 1.9 }[input.activityLevel];
  const bmr = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age + genderOffset;
  const maintenanceCalories = roundInt((bmr * activityFactor + input.trainingFrequency * 35) / 10) * 10;
  const goalDelta = { Cut: -450, Maintain: 0, "Lean Bulk": 220, Bulk: 450 }[input.goalType];
  const dailyCaloriesTarget = Math.max(1200, maintenanceCalories + goalDelta);
  const proteinGramsTarget = roundInt(input.weightKg * (input.goalType === "Cut" ? 2.2 : 2));
  const fatGramsTarget = roundInt(input.weightKg * (input.goalType === "Bulk" ? 0.9 : 0.8));
  const carbsGramsTarget = Math.max(80, roundInt((dailyCaloriesTarget - proteinGramsTarget * 4 - fatGramsTarget * 9) / 4));
  return {
    maintenanceCalories,
    dailyCaloriesTarget,
    proteinGramsTarget,
    carbsGramsTarget,
    fatGramsTarget,
    fiberGramsTarget: 30,
    goalType: input.goalType,
    explanation: `Basierend auf Aktivität, Training und Ziel schätzen wir ${maintenanceCalories} kcal Erhaltung. Für ${input.goalType} empfehlen wir ${dailyCaloriesTarget} kcal mit hohem Protein als Startwert.`,
    source: "FALLBACK" as const,
    confidence: "MEDIUM" as const
  };
}

function mapProfile(profile: {
  id: string;
  userId: string;
  goalType: string;
  isAiOptimized: boolean;
  setupCompletedAt: Date | null;
  maintenanceCalories: number | null;
  dailyCaloriesTarget: number;
  proteinGramsTarget: number;
  carbsGramsTarget: number;
  fatGramsTarget: number;
  fiberGramsTarget: number;
  waterMlTarget: number;
  bodyWeightGoalKg: Prisma.Decimal | null;
  targetTimeframeWeeks: number | null;
  onboardingData: Prisma.JsonValue | null;
  lastAiRecommendation: Prisma.JsonValue | null;
  aiExplanation: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...profile,
    bodyWeightGoalKg: toNumber(profile.bodyWeightGoalKg)
  };
}

function mapFoodItem(foodItem: Prisma.FoodItemGetPayload<Record<string, never>>) {
  return {
    ...foodItem,
    caloriesPer100g: Number(foodItem.caloriesPer100g),
    proteinPer100g: Number(foodItem.proteinPer100g),
    carbsPer100g: Number(foodItem.carbsPer100g),
    fatPer100g: Number(foodItem.fatPer100g),
    fiberPer100g: toNumber(foodItem.fiberPer100g),
    sugarPer100g: toNumber(foodItem.sugarPer100g),
    saltPer100g: toNumber(foodItem.saltPer100g)
  };
}

function recipeNutrition(recipe: Prisma.RecipeGetPayload<{ include: typeof recipeInclude }>) {
  const totals = recipe.ingredients.reduce((sum, ingredient) => {
    const grams = Number(ingredient.amountGrams);
    return addTotals(sum, {
      calories: scalePer100(ingredient.foodItem.caloriesPer100g, grams),
      proteinGrams: scalePer100(ingredient.foodItem.proteinPer100g, grams),
      carbsGrams: scalePer100(ingredient.foodItem.carbsPer100g, grams),
      fatGrams: scalePer100(ingredient.foodItem.fatPer100g, grams),
      fiberGrams: ingredient.foodItem.fiberPer100g ? scalePer100(ingredient.foodItem.fiberPer100g, grams) : 0
    });
  }, emptyTotals());
  const final = finalizeTotals(totals);
  return {
    totals: final,
    perServing: {
      calories: round(final.calories / recipe.servings),
      proteinGrams: round(final.proteinGrams / recipe.servings),
      carbsGrams: round(final.carbsGrams / recipe.servings),
      fatGrams: round(final.fatGrams / recipe.servings),
      fiberGrams: round(final.fiberGrams / recipe.servings)
    }
  };
}

function mapRecipe(recipe: Prisma.RecipeGetPayload<{ include: typeof recipeInclude }>) {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((ingredient) => ({
      ...ingredient,
      amountGrams: Number(ingredient.amountGrams),
      foodItem: mapFoodItem(ingredient.foodItem)
    })),
    nutrition: recipeNutrition(recipe)
  };
}

function mapMealLog(mealLog: Prisma.MealLogGetPayload<{ include: typeof mealLogInclude }>) {
  return {
    ...mealLog,
    items: mealLog.items.map((item) => ({
      ...item,
      amountGrams: Number(item.amountGrams),
      calories: Number(item.calories),
      proteinGrams: Number(item.proteinGrams),
      carbsGrams: Number(item.carbsGrams),
      fatGrams: Number(item.fatGrams),
      fiberGrams: Number(item.fiberGrams),
      confidence: toNumber(item.confidence),
      foodItem: item.foodItem ? mapFoodItem(item.foodItem) : null
    }))
  };
}

function mapWaterLog(log: { id: string; userId: string; loggedAt: Date; amountMl: number; createdAt: Date }) {
  return log;
}

function mapBodyWeightLog(log: { id: string; userId: string; loggedAt: Date; weightKg: Prisma.Decimal; notes: string | null; createdAt: Date }) {
  return { ...log, weightKg: Number(log.weightKg) };
}

async function defaultProfile(userId: string) {
  return prisma.nutritionProfile.upsert({
    where: { userId },
    update: {},
    create: { userId }
  });
}

async function findFoodItemForUser(userId: string, foodItemId: string) {
  return prisma.foodItem.findFirst({ where: { id: foodItemId, OR: [{ userId }, { userId: null }] } });
}

async function buildMealLogItems(userId: string, items: z.infer<typeof mealLogItemInputSchema>[]) {
  const result = [];
  for (const [index, item] of items.entries()) {
    if (item.foodItemId) {
      const foodItem = await findFoodItemForUser(userId, item.foodItemId);
      if (!foodItem) return null;
      result.push({
        foodItemId: foodItem.id,
        recipeId: null,
        displayName: item.displayName ?? foodItem.name,
        amountGrams: item.amountGrams,
        calories: scalePer100(foodItem.caloriesPer100g, item.amountGrams),
        proteinGrams: scalePer100(foodItem.proteinPer100g, item.amountGrams),
        carbsGrams: scalePer100(foodItem.carbsPer100g, item.amountGrams),
        fatGrams: scalePer100(foodItem.fatPer100g, item.amountGrams),
        fiberGrams: foodItem.fiberPer100g ? scalePer100(foodItem.fiberPer100g, item.amountGrams) : 0,
        source: item.source,
        confidence: item.confidence ?? null,
        sortOrder: index + 1
      });
      continue;
    }

    if (item.recipeId) {
      const recipe = await prisma.recipe.findFirst({ where: { id: item.recipeId, userId }, include: recipeInclude });
      if (!recipe) return null;
      const nutrition = recipeNutrition(recipe).perServing;
      const servings = item.amountGrams;
      result.push({
        foodItemId: null,
        recipeId: recipe.id,
        displayName: item.displayName ?? recipe.name,
        amountGrams: servings,
        calories: round(nutrition.calories * servings),
        proteinGrams: round(nutrition.proteinGrams * servings),
        carbsGrams: round(nutrition.carbsGrams * servings),
        fatGrams: round(nutrition.fatGrams * servings),
        fiberGrams: round(nutrition.fiberGrams * servings),
        source: "RECIPE" as const,
        confidence: item.confidence ?? null,
        sortOrder: index + 1
      });
      continue;
    }

    if (item.calories === undefined || item.proteinGrams === undefined || item.carbsGrams === undefined || item.fatGrams === undefined || !item.displayName) {
      return null;
    }
    result.push({
      foodItemId: null,
      recipeId: null,
      displayName: item.displayName,
      amountGrams: item.amountGrams,
      calories: item.calories,
      proteinGrams: item.proteinGrams,
      carbsGrams: item.carbsGrams,
      fatGrams: item.fatGrams,
      fiberGrams: item.fiberGrams ?? 0,
      source: item.source,
      confidence: item.confidence ?? null,
      sortOrder: index + 1
    });
  }
  return result;
}

async function getOrCreateAiFood(query: string, userId: string) {
  const canonicalKey = normalizeFoodQuery(query);
  const cached = await prisma.foodItem.findUnique({ where: { canonicalKey } });
  if (cached) return { foodItem: cached, estimate: { confidence: null, note: "Aus Cache geladen.", model: "cache", cached: true } };

  const estimate = await estimateFoodItem(query);
  const foodItemData = {
    source: "AI_ESTIMATE" as const,
    userId: null,
    brand: null,
    barcode: null,
    canonicalKey,
    caloriesPer100g: estimate.result.caloriesPer100g,
    proteinPer100g: estimate.result.proteinPer100g,
    carbsPer100g: estimate.result.carbsPer100g,
    fatPer100g: estimate.result.fatPer100g,
    fiberPer100g: estimate.result.fiberPer100g,
    sugarPer100g: estimate.result.sugarPer100g,
    saltPer100g: estimate.result.saltPer100g
  };
  const foodItem = await prisma.foodItem.create({
    data: { name: canonicalFoodName(estimate.result.name || query), ...foodItemData }
  }).catch(async (error) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return prisma.foodItem.findUnique({ where: { canonicalKey } });
    }
    throw error;
  });
  if (!foodItem) throw new Error("Lebensmittel konnte nicht gespeichert werden");
  await recordAiUsage({
    userId,
    requestType: "FOOD_TEXT_ESTIMATE",
    provider: "OPENROUTER",
    model: estimate.model,
    status: "SUCCESS",
    responseBody: estimate.responseBody,
    sourceId: foodItem.id
  });
  return { foodItem, estimate: { confidence: estimate.result.confidence, note: estimate.result.note, model: estimate.model, cached: false } };
}

function parseSimpleMealText(text: string) {
  return text
    .split(/,|\bund\b|\+/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((part) => {
      const gramMatch = part.match(/(\d+(?:[.,]\d+)?)\s*(g|gramm|ml)\b/i);
      const pieceMatch = part.match(/\b(eine?n?|1)\s+/i);
      const amountGrams = gramMatch ? Number(gramMatch[1].replace(",", ".")) : pieceMatch ? 120 : 100;
      const name = part
        .replace(/(\d+(?:[.,]\d+)?)\s*(g|gramm|ml)\b/gi, "")
        .replace(/\b(eine?n?|1)\b/gi, "")
        .trim();
      return { name: name || part, amountGrams };
    });
}

export async function nutritionRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/nutrition/profile", async (request) => {
    const user = request.user as { sub: string };
    const profile = await defaultProfile(user.sub);
    return { profile: mapProfile(profile) };
  });

  app.patch("/nutrition/profile", async (request, reply) => {
    const parsed = profileInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Ernährungsziele");
    const user = request.user as { sub: string };
    const profile = await prisma.nutritionProfile.upsert({
      where: { userId: user.sub },
      create: { userId: user.sub, ...parsed.data },
      update: parsed.data
    });
    return { profile: mapProfile(profile) };
  });

  app.post("/nutrition/goals/ai-recommendation", async (request, reply) => {
    const parsed = nutritionGoalSetupSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Angaben für das AI Goal Setup");
    const user = request.user as { sub: string };
    try {
      const recommendation = await analyzeNutritionGoals(parsed.data);
      await recordAiUsage({
        userId: user.sub,
        requestType: "NUTRITION_GOAL_SETUP",
        provider: "OPENROUTER",
        model: recommendation.model,
        status: "SUCCESS",
        responseBody: recommendation.responseBody
      });
      return { recommendation: { ...recommendation.result, goalType: parsed.data.goalType, source: "AI" as const } };
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI Goal Setup konnte nicht berechnet werden";
      await recordAiUsage({
        userId: user.sub,
        requestType: "NUTRITION_GOAL_SETUP",
        provider: "OPENROUTER",
        model: process.env.OPENROUTER_MODEL ?? "unknown",
        status: "FALLBACK",
        errorMessage: message
      }).catch(() => undefined);
      return { recommendation: fallbackGoalRecommendation(parsed.data) };
    }
  });

  app.post("/nutrition/goals/apply", async (request, reply) => {
    const parsed = applyGoalSetupSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Zielwerte");
    const user = request.user as { sub: string };
    const { onboarding, recommendation, isAiOptimized } = parsed.data;
    const profile = await prisma.nutritionProfile.upsert({
      where: { userId: user.sub },
      create: {
        userId: user.sub,
        goalType: onboarding.goalType,
        isAiOptimized,
        setupCompletedAt: new Date(),
        maintenanceCalories: recommendation.maintenanceCalories ?? null,
        dailyCaloriesTarget: recommendation.dailyCaloriesTarget,
        proteinGramsTarget: recommendation.proteinGramsTarget,
        carbsGramsTarget: recommendation.carbsGramsTarget,
        fatGramsTarget: recommendation.fatGramsTarget,
        fiberGramsTarget: recommendation.fiberGramsTarget,
        bodyWeightGoalKg: onboarding.targetWeightKg ?? null,
        targetTimeframeWeeks: onboarding.timeframeWeeks ?? null,
        onboardingData: onboarding,
        lastAiRecommendation: recommendation,
        aiExplanation: recommendation.explanation ?? null
      },
      update: {
        goalType: onboarding.goalType,
        isAiOptimized,
        setupCompletedAt: new Date(),
        maintenanceCalories: recommendation.maintenanceCalories ?? null,
        dailyCaloriesTarget: recommendation.dailyCaloriesTarget,
        proteinGramsTarget: recommendation.proteinGramsTarget,
        carbsGramsTarget: recommendation.carbsGramsTarget,
        fatGramsTarget: recommendation.fatGramsTarget,
        fiberGramsTarget: recommendation.fiberGramsTarget,
        bodyWeightGoalKg: onboarding.targetWeightKg ?? null,
        targetTimeframeWeeks: onboarding.timeframeWeeks ?? null,
        onboardingData: onboarding,
        lastAiRecommendation: recommendation,
        aiExplanation: recommendation.explanation ?? null
      }
    });
    await prisma.bodyWeightLog.create({
      data: { userId: user.sub, loggedAt: new Date(), weightKg: onboarding.weightKg, notes: "AI Goal Setup" }
    }).catch(() => undefined);
    return { profile: mapProfile(profile) };
  });

  app.get("/nutrition/summary", async (request, reply) => {
    const user = request.user as { sub: string };
    const query = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(request.query);
    if (!query.success) return sendError(reply, 400, "Ungültiges Datum");
    const { start, end } = dayRange(query.data.date);
    const [profile, mealLogs, waterLogs, bodyWeightLogs] = await Promise.all([
      defaultProfile(user.sub),
      prisma.mealLog.findMany({ where: { userId: user.sub, loggedAt: { gte: start, lt: end } }, orderBy: { loggedAt: "asc" }, include: mealLogInclude }),
      prisma.waterLog.findMany({ where: { userId: user.sub, loggedAt: { gte: start, lt: end } }, orderBy: { loggedAt: "asc" } }),
      prisma.bodyWeightLog.findMany({ where: { userId: user.sub, loggedAt: { gte: start, lt: end } }, orderBy: { loggedAt: "desc" } })
    ]);
    const totals = mealLogs.flatMap((log) => log.items).reduce(addTotals, emptyTotals());
    const finalTotals = finalizeTotals(totals);
    return {
      profile: mapProfile(profile),
      totals: finalTotals,
      remaining: {
        calories: round(profile.dailyCaloriesTarget - finalTotals.calories),
        proteinGrams: round(profile.proteinGramsTarget - finalTotals.proteinGrams),
        carbsGrams: round(profile.carbsGramsTarget - finalTotals.carbsGrams),
        fatGrams: round(profile.fatGramsTarget - finalTotals.fatGrams),
        fiberGrams: round(profile.fiberGramsTarget - finalTotals.fiberGrams)
      },
      mealLogs: mealLogs.map(mapMealLog),
      waterLogs: waterLogs.map(mapWaterLog),
      waterTotalMl: waterLogs.reduce((sum, log) => sum + log.amountMl, 0),
      bodyWeightLogs: bodyWeightLogs.map(mapBodyWeightLog),
      latestWeightKg: bodyWeightLogs[0] ? Number(bodyWeightLogs[0].weightKg) : null
    };
  });

  app.get("/nutrition/weekly", async (request, reply) => {
    const user = request.user as { sub: string };
    const query = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(request.query);
    if (!query.success) return sendError(reply, 400, "Ungültiges Datum");
    const { start, end } = previousDays(query.data.date, 7);
    const [profile, mealLogs, weights] = await Promise.all([
      defaultProfile(user.sub),
      prisma.mealLog.findMany({ where: { userId: user.sub, loggedAt: { gte: start, lt: end } }, include: mealLogInclude }),
      prisma.bodyWeightLog.findMany({ where: { userId: user.sub, loggedAt: { gte: start, lt: end } }, orderBy: { loggedAt: "asc" } })
    ]);
    const totals = mealLogs.flatMap((log) => log.items).reduce(addTotals, emptyTotals());
    const averages = {
      calories: round(totals.calories / 7),
      proteinGrams: round(totals.proteinGrams / 7),
      carbsGrams: round(totals.carbsGrams / 7),
      fatGrams: round(totals.fatGrams / 7),
      fiberGrams: round(totals.fiberGrams / 7)
    };
    const calorieDelta = averages.calories - profile.dailyCaloriesTarget;
    const adherence = Math.max(0, Math.min(100, 100 - Math.abs(calorieDelta) / Math.max(1, profile.dailyCaloriesTarget) * 100));
    const firstWeight = weights[0] ? Number(weights[0].weightKg) : null;
    const lastWeight = weights.at(-1) ? Number(weights.at(-1)?.weightKg) : null;
    const weightTrendKg = firstWeight !== null && lastWeight !== null ? round(lastWeight - firstWeight) : null;
    const insight = calorieDelta > 200
      ? `Deine Kalorien liegen im Schnitt ${Math.round(calorieDelta)} kcal über dem Ziel. Wenn das Gewicht zu schnell steigt, reduziere eher Carbs oder Fett.`
      : calorieDelta < -200
        ? `Du liegst im Schnitt ${Math.abs(Math.round(calorieDelta))} kcal unter dem Ziel. Wenn Performance leidet, erhöhe die Kalorien leicht.`
        : "Deine Woche liegt nah am Ziel. Halte Protein konstant und nutze Gewichtstrend für kleine Anpassungen.";
    return {
      averages,
      complianceScore: Math.round(adherence),
      weightTrendKg,
      aiInsight: insight,
      suggestedAdjustment: {
        calorieTarget: Math.round(profile.dailyCaloriesTarget + (calorieDelta > 200 ? -100 : calorieDelta < -200 ? 100 : 0)),
        proteinGramsTarget: profile.proteinGramsTarget,
        carbsGramsTarget: Math.max(80, profile.carbsGramsTarget + (calorieDelta > 200 ? -25 : calorieDelta < -200 ? 25 : 0)),
        fatGramsTarget: profile.fatGramsTarget
      }
    };
  });

  app.get("/nutrition/food-items", async (request, reply) => {
    const user = request.user as { sub: string };
    const query = z.object({ query: z.string().trim().max(120).optional() }).safeParse(request.query);
    if (!query.success) return sendError(reply, 400, "Ungültige Suche");
    const search = query.data.query ?? "";
    const foodItems = await prisma.foodItem.findMany({
      where: {
        OR: [{ userId: user.sub }, { userId: null }],
        ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {})
      },
      orderBy: [{ userId: "desc" }, { source: "asc" }, { name: "asc" }],
      take: 60
    });
    return { foodItems: foodItems.map(mapFoodItem) };
  });

  app.post("/nutrition/food-items", async (request, reply) => {
    const parsed = foodItemInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Lebensmittel");
    const user = request.user as { sub: string };
    const foodItem = await prisma.foodItem.create({
      data: {
        userId: user.sub,
        source: "MANUAL",
        ...parsed.data,
        brand: parsed.data.brand ?? null,
        barcode: parsed.data.barcode ?? null,
        canonicalKey: null
      }
    }).catch((error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    });
    if (!foodItem) return sendError(reply, 409, "Dieses Lebensmittel existiert bereits");
    return reply.status(201).send({ foodItem: mapFoodItem(foodItem) });
  });

  app.post("/nutrition/food-items/estimate", async (request, reply) => {
    const parsed = foodEstimateInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Lebensmittelsuche");
    const user = request.user as { sub: string };
    try {
      const result = await getOrCreateAiFood(parsed.data.query, user.sub);
      return reply.status(result.estimate.cached ? 200 : 201).send({ foodItem: mapFoodItem(result.foodItem), estimate: result.estimate });
    } catch (error) {
      const message = error instanceof Error ? error.message : "KI-Lebensmittel konnte nicht erstellt werden";
      await recordAiUsage({
        userId: user.sub,
        requestType: "FOOD_TEXT_ESTIMATE",
        provider: "OPENROUTER",
        model: process.env.OPENROUTER_MODEL ?? "unknown",
        status: "ERROR",
        errorMessage: message
      }).catch(() => undefined);
      return sendError(reply, message.includes("konfiguriert") ? 503 : 502, message);
    }
  });

  app.post("/nutrition/text-parse", async (request, reply) => {
    const parsed = textMealInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Texteingabe");
    const user = request.user as { sub: string };
    const parsedItems = parseSimpleMealText(parsed.data.text);
    if (parsedItems.length === 0) return sendError(reply, 400, "Keine Lebensmittel erkannt");
    try {
      const items = [];
      for (const item of parsedItems) {
        const result = await getOrCreateAiFood(item.name, user.sub);
        const food = result.foodItem;
        items.push({
          foodItem: mapFoodItem(food),
          displayName: food.name,
          amountGrams: item.amountGrams,
          calories: scalePer100(food.caloriesPer100g, item.amountGrams),
          proteinGrams: scalePer100(food.proteinPer100g, item.amountGrams),
          carbsGrams: scalePer100(food.carbsPer100g, item.amountGrams),
          fatGrams: scalePer100(food.fatPer100g, item.amountGrams),
          fiberGrams: food.fiberPer100g ? scalePer100(food.fiberPer100g, item.amountGrams) : 0,
          confidence: result.estimate.confidence,
          cached: result.estimate.cached
        });
      }
      return { items };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Texteingabe konnte nicht analysiert werden";
      return sendError(reply, message.includes("konfiguriert") ? 503 : 502, message);
    }
  });

  app.get("/nutrition/barcode/:barcode", async (request, reply) => {
    const { barcode } = request.params as { barcode: string };
    if (!/^\d{6,20}$/.test(barcode)) return sendError(reply, 400, "Ungültiger Barcode");
    const cached = await prisma.foodItem.findUnique({ where: { barcode } });
    if (cached) return { foodItem: mapFoodItem(cached), cached: true };
    const product = await fetchOpenFoodFactsProduct(barcode);
    if (!product) return sendError(reply, 404, "Produkt nicht gefunden oder Nährwerte fehlen");
    const foodItem = await prisma.foodItem.upsert({
      where: { barcode },
      create: { ...product, source: "OPEN_FOOD_FACTS", userId: null, canonicalKey: null },
      update: { ...product, source: "OPEN_FOOD_FACTS", userId: null, canonicalKey: null }
    });
    return { foodItem: mapFoodItem(foodItem), cached: false };
  });

  app.get("/nutrition/recipes", async (request) => {
    const user = request.user as { sub: string };
    const recipes = await prisma.recipe.findMany({ where: { userId: user.sub }, orderBy: { updatedAt: "desc" }, include: recipeInclude });
    return { recipes: recipes.map(mapRecipe) };
  });

  app.post("/nutrition/recipes", async (request, reply) => {
    const parsed = recipeInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Rezept");
    const user = request.user as { sub: string };
    for (const ingredient of parsed.data.ingredients) {
      const foodItem = await findFoodItemForUser(user.sub, ingredient.foodItemId);
      if (!foodItem) return sendError(reply, 404, "Zutat nicht gefunden");
    }
    const recipe = await prisma.recipe.create({
      data: {
        userId: user.sub,
        name: parsed.data.name,
        servings: parsed.data.servings,
        notes: parsed.data.notes ?? null,
        ingredients: {
          create: parsed.data.ingredients.map((ingredient, index) => ({
            foodItemId: ingredient.foodItemId,
            amountGrams: ingredient.amountGrams,
            sortOrder: index + 1
          }))
        }
      },
      include: recipeInclude
    }).catch((error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    });
    if (!recipe) return sendError(reply, 409, "Dieses Rezept existiert bereits");
    return reply.status(201).send({ recipe: mapRecipe(recipe) });
  });

  app.delete("/nutrition/recipes/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const recipe = await prisma.recipe.findFirst({ where: { id, userId: user.sub } });
    if (!recipe) return sendError(reply, 404, "Rezept nicht gefunden");
    await prisma.recipe.delete({ where: { id } });
    return { ok: true };
  });

  app.post("/nutrition/meal-logs", async (request, reply) => {
    const parsed = mealLogInputSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Mahlzeit");
    const user = request.user as { sub: string };
    const items = await buildMealLogItems(user.sub, parsed.data.items);
    if (!items) return sendError(reply, 400, "Mahlzeit konnte nicht berechnet werden");
    const mealLog = await prisma.mealLog.create({
      data: {
        userId: user.sub,
        loggedAt: new Date(parsed.data.loggedAt),
        mealType: parsed.data.mealType,
        notes: parsed.data.notes ?? null,
        items: { create: items }
      },
      include: mealLogInclude
    });
    return reply.status(201).send({ mealLog: mapMealLog(mealLog) });
  });

  app.delete("/nutrition/meal-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const mealLog = await prisma.mealLog.findFirst({ where: { id, userId: user.sub } });
    if (!mealLog) return sendError(reply, 404, "Mahlzeit nicht gefunden");
    await prisma.mealLog.delete({ where: { id } });
    return { ok: true };
  });

  app.post("/nutrition/water-logs", async (request, reply) => {
    const parsed = z.object({ loggedAt: z.string().datetime(), amountMl: z.number().int().min(1).max(10000) }).safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Wassermenge");
    const user = request.user as { sub: string };
    const waterLog = await prisma.waterLog.create({ data: { userId: user.sub, loggedAt: new Date(parsed.data.loggedAt), amountMl: parsed.data.amountMl } });
    return reply.status(201).send({ waterLog: mapWaterLog(waterLog) });
  });

  app.delete("/nutrition/water-logs/:id", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const waterLog = await prisma.waterLog.findFirst({ where: { id, userId: user.sub } });
    if (!waterLog) return sendError(reply, 404, "Wasserlog nicht gefunden");
    await prisma.waterLog.delete({ where: { id } });
    return { ok: true };
  });

  app.post("/nutrition/body-weight-logs", async (request, reply) => {
    const parsed = z.object({
      loggedAt: z.string().datetime(),
      weightKg: z.number().min(30).max(250),
      notes: z.string().trim().max(500).nullable().optional()
    }).safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Gewicht");
    const user = request.user as { sub: string };
    const bodyWeightLog = await prisma.bodyWeightLog.create({
      data: { userId: user.sub, loggedAt: new Date(parsed.data.loggedAt), weightKg: parsed.data.weightKg, notes: parsed.data.notes ?? null }
    });
    return reply.status(201).send({ bodyWeightLog: mapBodyWeightLog(bodyWeightLog) });
  });

  app.post("/nutrition/analyze-photo", async (request, reply) => {
    const parsed = analyzePhotoSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Foto");
    const user = request.user as { sub: string };
    try {
      const analysis = await analyzeFoodImage(parsed.data.imageDataUrl);
      const created = await prisma.foodAnalysis.create({
        data: { userId: user.sub, inputType: "PHOTO", provider: "OPENROUTER", model: analysis.model, rawResult: analysis.result }
      });
      await recordAiUsage({
        userId: user.sub,
        requestType: "FOOD_PHOTO_ANALYSIS",
        provider: "OPENROUTER",
        model: analysis.model,
        status: "SUCCESS",
        responseBody: analysis.responseBody,
        sourceId: created.id
      });
      return { analysisId: created.id, result: analysis.result };
    } catch (error) {
      const message = error instanceof Error ? error.message : "KI-Analyse fehlgeschlagen";
      await recordAiUsage({
        userId: user.sub,
        requestType: "FOOD_PHOTO_ANALYSIS",
        provider: "OPENROUTER",
        model: process.env.OPENROUTER_MODEL ?? "unknown",
        status: "ERROR",
        errorMessage: message
      }).catch(() => undefined);
      return sendError(reply, message.includes("konfiguriert") ? 503 : 502, message);
    }
  });

  app.post("/nutrition/analyses/:id/confirm", async (request, reply) => {
    const parsed = confirmAnalysisSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige Analyse");
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const analysis = await prisma.foodAnalysis.findFirst({ where: { id, userId: user.sub, status: "PENDING" } });
    if (!analysis) return sendError(reply, 404, "Analyse nicht gefunden");
    const safeResult = aiNutritionResultSchema.safeParse({
      items: parsed.data.items,
      totalCalories: parsed.data.items.reduce((sum, item) => sum + item.calories, 0),
      warnings: []
    });
    if (!safeResult.success) return sendError(reply, 400, "Analyse konnte nicht gespeichert werden");
    const mealLog = await prisma.$transaction(async (tx) => {
      const created = await tx.mealLog.create({
        data: {
          userId: user.sub,
          loggedAt: new Date(parsed.data.loggedAt ?? new Date().toISOString()),
          mealType: parsed.data.mealType,
          notes: parsed.data.notes ?? "AI estimate - portions reviewed by user",
          items: {
            create: parsed.data.items.map((item, index) => ({
              displayName: item.name,
              amountGrams: item.estimatedAmountGrams,
              calories: item.calories,
              proteinGrams: item.proteinGrams,
              carbsGrams: item.carbsGrams,
              fatGrams: item.fatGrams,
              fiberGrams: 0,
              source: "AI_PHOTO",
              confidence: item.confidence ?? null,
              sortOrder: index + 1
            }))
          }
        },
        include: mealLogInclude
      });
      await tx.foodAnalysis.update({ where: { id }, data: { status: "CONFIRMED", createdMealLogId: created.id, rawResult: safeResult.data } });
      return created;
    });
    return { mealLog: mapMealLog(mealLog) };
  });

  app.post("/nutrition/analyses/:id/discard", async (request, reply) => {
    const user = request.user as { sub: string };
    const { id } = request.params as { id: string };
    const analysis = await prisma.foodAnalysis.findFirst({ where: { id, userId: user.sub, status: "PENDING" } });
    if (!analysis) return sendError(reply, 404, "Analyse nicht gefunden");
    await prisma.foodAnalysis.update({ where: { id }, data: { status: "DISCARDED" } });
    return { ok: true };
  });
}
