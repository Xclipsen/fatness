import { z } from "zod";
import { env } from "../../config/env.js";

export const aiNutritionItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  estimatedAmountGrams: z.number().positive().max(5000),
  calories: z.number().nonnegative().max(10000),
  proteinGrams: z.number().nonnegative().max(1000),
  carbsGrams: z.number().nonnegative().max(1000),
  fatGrams: z.number().nonnegative().max(1000),
  confidence: z.number().min(0).max(1),
  notes: z.string().trim().max(300).optional()
});

export const aiNutritionResultSchema = z.object({
  items: z.array(aiNutritionItemSchema).min(1).max(12),
  mealName: z.string().trim().max(120).optional(),
  totalCalories: z.number().nonnegative().max(20000),
  warnings: z.array(z.string().trim().max(240)).max(6)
});

export type AiNutritionResult = z.infer<typeof aiNutritionResultSchema>;

const photoAnalysisResponseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      minItems: 1,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          estimatedAmountGrams: { type: "number" },
          calories: { type: "number" },
          proteinGrams: { type: "number" },
          carbsGrams: { type: "number" },
          fatGrams: { type: "number" },
          confidence: { type: "number" },
          notes: { type: "string" }
        },
        required: ["name", "estimatedAmountGrams", "calories", "proteinGrams", "carbsGrams", "fatGrams", "confidence", "notes"]
      }
    },
    mealName: { type: "string" },
    totalCalories: { type: "number" },
    warnings: {
      type: "array",
      maxItems: 6,
      items: { type: "string" }
    }
  },
  required: ["items", "mealName", "totalCalories", "warnings"]
} as const;

export const aiFoodEstimateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(120).nullable(),
  caloriesPer100g: z.number().nonnegative().max(1000),
  proteinPer100g: z.number().nonnegative().max(100),
  carbsPer100g: z.number().nonnegative().max(100),
  fatPer100g: z.number().nonnegative().max(100),
  fiberPer100g: z.number().nonnegative().max(100).nullable(),
  sugarPer100g: z.number().nonnegative().max(100).nullable(),
  saltPer100g: z.number().nonnegative().max(100).nullable(),
  confidence: z.number().min(0).max(1),
  note: z.string().trim().max(240)
});

export type AiFoodEstimate = z.infer<typeof aiFoodEstimateSchema>;

export const aiNutritionGoalRecommendationSchema = z.object({
  maintenanceCalories: z.number().int().min(800).max(10000),
  dailyCaloriesTarget: z.number().int().min(800).max(10000),
  proteinGramsTarget: z.number().int().min(0).max(1000),
  carbsGramsTarget: z.number().int().min(0).max(1500),
  fatGramsTarget: z.number().int().min(0).max(1000),
  fiberGramsTarget: z.number().int().min(0).max(200),
  explanation: z.string().trim().min(20).max(420),
  confidence: z.enum(["HIGH", "MEDIUM", "LOW"])
});

export type AiNutritionGoalRecommendation = z.infer<typeof aiNutritionGoalRecommendationSchema>;
export type AiNutritionGoalInput = {
  age: number;
  gender: "male" | "female" | "diverse";
  heightCm: number;
  weightKg: number;
  activityLevel: "low" | "moderate" | "high" | "athlete";
  trainingFrequency: number;
  goalType: "Cut" | "Maintain" | "Lean Bulk" | "Bulk";
  targetWeightKg?: number | null;
  timeframeWeeks?: number | null;
};

const goalRecommendationResponseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    maintenanceCalories: { type: "integer" },
    dailyCaloriesTarget: { type: "integer" },
    proteinGramsTarget: { type: "integer" },
    carbsGramsTarget: { type: "integer" },
    fatGramsTarget: { type: "integer" },
    fiberGramsTarget: { type: "integer" },
    explanation: { type: "string" },
    confidence: { type: "string", enum: ["HIGH", "MEDIUM", "LOW"] }
  },
  required: [
    "maintenanceCalories",
    "dailyCaloriesTarget",
    "proteinGramsTarget",
    "carbsGramsTarget",
    "fatGramsTarget",
    "fiberGramsTarget",
    "explanation",
    "confidence"
  ]
} as const;

function parseDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/(?:png|jpe?g|webp));base64,([a-zA-Z0-9+/=]+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

function parseOpenRouterError(errorText: string) {
  try {
    const parsed = JSON.parse(errorText) as { error?: { message?: string; metadata?: { raw?: string } } };
    const raw = parsed.error?.metadata?.raw;
    if (raw) {
      const rawParsed = JSON.parse(raw) as { error?: { message?: string; code?: string } };
      if (rawParsed.error?.message) return rawParsed.error.message;
    }
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    // Fall through to generic handling below.
  }
  return errorText.slice(0, 300);
}

function parseJsonContent(content: string) {
  try {
    return JSON.parse(content);
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("KI-Antwort konnte nicht gelesen werden");
    return JSON.parse(match[0]);
  }
}

export async function analyzeFoodImage(dataUrl: string): Promise<{ result: AiNutritionResult; model: string; responseBody: unknown }> {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("KI-Analyse ist noch nicht konfiguriert");
  }

  const parsedImage = parseDataUrl(dataUrl);
  if (!parsedImage) throw new Error("Ungültiges Bildformat");
  if (parsedImage.base64.length > 900_000) throw new Error("Bild ist zu groß. Bitte wähle ein normales Foto oder Screenshot.");

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      ...(env.OPENROUTER_SITE_URL ? { "HTTP-Referer": env.OPENROUTER_SITE_URL } : {}),
      "X-Title": env.OPENROUTER_APP_NAME
    },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL,
      messages: [
        {
          role: "system",
          content: "Du bist ein vorsichtiger Ernährungslogger. Schätze sichtbare Lebensmittel, Portionen, Kalorien und Makros. Antworte nur als JSON nach Schema."
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Analysiere das Essen für deutsches Kalorien-Tracking. Nutze kurze deutsche Namen. Bei Unsicherheit warnings und niedrige confidence."
            },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: "low" }
            }
          ]
        }
      ],
      max_tokens: 700,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "food_photo_analysis",
          strict: true,
          schema: photoAnalysisResponseSchema
        }
      }
    })
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const providerMessage = parseOpenRouterError(errorText);
    console.warn(`OpenRouter image analysis failed: ${providerMessage}`);
    if (errorText.includes("image_parse_error") || errorText.includes("unsupported image")) {
      throw new Error("Foto konnte vom KI-Anbieter nicht gelesen werden. Bitte mache ein neues Foto mit normaler Kamera-Aufnahme.");
    }
    if (response.status === 402 || errorText.toLowerCase().includes("credits")) {
      throw new Error("OpenRouter-Guthaben reicht für die KI-Analyse nicht aus");
    }
    throw new Error(`KI-Analyse fehlgeschlagen: ${providerMessage || "Anbieterfehler"}`);
  }

  const body = await response.json() as { choices?: { message?: { content?: string } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("KI-Antwort war leer");

  const parsed = aiNutritionResultSchema.safeParse(parseJsonContent(content));
  if (!parsed.success) throw new Error("KI-Antwort konnte nicht gelesen werden");
  return { result: parsed.data, model: env.OPENROUTER_MODEL, responseBody: body };
}

export async function estimateFoodItem(query: string): Promise<{ result: AiFoodEstimate; model: string; responseBody: unknown }> {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("KI-Analyse ist noch nicht konfiguriert");
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      ...(env.OPENROUTER_SITE_URL ? { "HTTP-Referer": env.OPENROUTER_SITE_URL } : {}),
      "X-Title": env.OPENROUTER_APP_NAME
    },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL,
      messages: [
        {
          role: "system",
          content: "Du bist eine vorsichtige deutschsprachige Lebensmitteldatenbank. Erzeuge durchschnittliche Nährwerte pro 100 g oder 100 ml. Antworte nur als JSON nach Schema. Nutze nur generische Lebensmittelbezeichnungen ohne Marken, Hersteller oder Produktlinien."
        },
        {
          role: "user",
          content: `Erstelle ein generisches Beispiel-Lebensmittel für diese Suche: ${query}. Wenn eine Marke oder ein Produktname genannt wird, wandle es in das naheliegendste generische Lebensmittel um, z.B. ESN Designer Whey -> Whey Protein, Ehrmann High Protein Pudding -> Protein Pudding, More Chunky Flavour -> Aroma Pulver. Setze brand immer auf null. Wenn es ein Getränk ist, behandle 100 ml wie 100 g. Nutze Durchschnittswerte, keine Heilversprechen.`
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "food_item_estimate",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              name: { type: "string" },
              brand: { type: ["string", "null"] },
              caloriesPer100g: { type: "number" },
              proteinPer100g: { type: "number" },
              carbsPer100g: { type: "number" },
              fatPer100g: { type: "number" },
              fiberPer100g: { type: ["number", "null"] },
              sugarPer100g: { type: ["number", "null"] },
              saltPer100g: { type: ["number", "null"] },
              confidence: { type: "number" },
              note: { type: "string" }
            },
            required: [
              "name",
              "brand",
              "caloriesPer100g",
              "proteinPer100g",
              "carbsPer100g",
              "fatPer100g",
              "fiberPer100g",
              "sugarPer100g",
              "saltPer100g",
              "confidence",
              "note"
            ]
          }
        }
      }
    })
  });

  if (!response.ok) {
    throw new Error("KI-Lebensmittel konnte nicht erstellt werden");
  }

  const body = await response.json() as { choices?: { message?: { content?: string } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("KI-Antwort war leer");

  const parsed = aiFoodEstimateSchema.safeParse(JSON.parse(content));
  if (!parsed.success) throw new Error("KI-Lebensmittel konnte nicht gelesen werden");
  return { result: parsed.data, model: env.OPENROUTER_MODEL, responseBody: body };
}

export async function analyzeNutritionGoals(input: AiNutritionGoalInput): Promise<{ result: AiNutritionGoalRecommendation; model: string; responseBody: unknown }> {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("KI-Analyse ist noch nicht konfiguriert");
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      ...(env.OPENROUTER_SITE_URL ? { "HTTP-Referer": env.OPENROUTER_SITE_URL } : {}),
      "X-Title": env.OPENROUTER_APP_NAME
    },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL,
      messages: [
        {
          role: "system",
          content: "Du bist ein seriöser deutschsprachiger Gym-Ernährungscoach. Erzeuge realistische Kalorien- und Makroziele für Muskelaufbau, Erhalt oder Diät. Antworte nur als JSON nach Schema."
        },
        {
          role: "user",
          content: `Berechne Nutrition-Ziele für diese Person: Alter ${input.age}, Geschlecht ${input.gender}, Größe ${input.heightCm} cm, Gewicht ${input.weightKg} kg, Aktivität ${input.activityLevel}, Training ${input.trainingFrequency}x/Woche, Ziel ${input.goalType}, Zielgewicht ${input.targetWeightKg ?? "nicht angegeben"} kg, Zeitraum ${input.timeframeWeeks ?? "nicht angegeben"} Wochen. Nutze hohes Protein für Krafttraining. Makros müssen zu den Kalorien passen. Die Erklärung soll kurz, deutsch und als Schätzung formuliert sein.`
        }
      ],
      max_tokens: 550,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "nutrition_goal_recommendation",
          strict: true,
          schema: goalRecommendationResponseSchema
        }
      }
    })
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const providerMessage = parseOpenRouterError(errorText);
    if (response.status === 402 || errorText.toLowerCase().includes("credits")) {
      throw new Error("OpenRouter-Guthaben reicht für das AI Goal Setup nicht aus");
    }
    throw new Error(`AI Goal Setup fehlgeschlagen: ${providerMessage || "Anbieterfehler"}`);
  }

  const body = await response.json() as { choices?: { message?: { content?: string } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("KI-Antwort war leer");

  const parsed = aiNutritionGoalRecommendationSchema.safeParse(parseJsonContent(content));
  if (!parsed.success) throw new Error("KI-Zielvorschlag konnte nicht gelesen werden");
  return { result: parsed.data, model: env.OPENROUTER_MODEL, responseBody: body };
}
