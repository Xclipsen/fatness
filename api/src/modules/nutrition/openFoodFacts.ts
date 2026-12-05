import { env } from "../../config/env.js";

export type OpenFoodFactsProduct = {
  barcode: string;
  name: string;
  brand: string | null;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  saltPer100g: number | null;
};

function numberFrom(value: unknown) {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

export async function fetchOpenFoodFactsProduct(barcode: string): Promise<OpenFoodFactsProduct | null> {
  const fields = [
    "code",
    "product_name",
    "product_name_de",
    "brands",
    "nutriments"
  ].join(",");
  const url = `${env.OPEN_FOOD_FACTS_BASE_URL}/api/v3/product/${encodeURIComponent(barcode)}?fields=${fields}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": `${env.OPENROUTER_APP_NAME}/0.1 (${env.OPENROUTER_SITE_URL ?? "local-testing"})`
    }
  });

  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Open Food Facts konnte nicht geladen werden");

  const body = await response.json() as { status?: string; product?: Record<string, unknown> };
  const product = body.product;
  if (!product) return null;

  const nutriments = (product.nutriments ?? {}) as Record<string, unknown>;
  const calories = numberFrom(nutriments["energy-kcal_100g"] ?? nutriments["energy-kcal"]);
  const protein = numberFrom(nutriments.proteins_100g ?? nutriments.proteins);
  const carbs = numberFrom(nutriments.carbohydrates_100g ?? nutriments.carbohydrates);
  const fat = numberFrom(nutriments.fat_100g ?? nutriments.fat);
  const name = String(product.product_name_de || product.product_name || "").trim();

  if (!name || calories === null || protein === null || carbs === null || fat === null) return null;

  return {
    barcode,
    name,
    brand: product.brands ? String(product.brands).split(",")[0]?.trim() || null : null,
    caloriesPer100g: calories,
    proteinPer100g: protein,
    carbsPer100g: carbs,
    fatPer100g: fat,
    fiberPer100g: numberFrom(nutriments.fiber_100g ?? nutriments.fiber),
    sugarPer100g: numberFrom(nutriments.sugars_100g ?? nutriments.sugars),
    saltPer100g: numberFrom(nutriments.salt_100g ?? nutriments.salt)
  };
}
