import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bot,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Dumbbell,
  Flame,
  Goal,
  Plus,
  QrCode,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Utensils,
  Weight
} from "lucide-react";
import { type ChangeEvent, type CSSProperties, type ReactNode, useMemo, useState } from "react";
import {
  analyzeNutritionPhoto,
  applyNutritionGoals,
  confirmNutritionAnalysis,
  createBodyWeightLog,
  createFoodItem,
  createMealLog,
  createRecipe,
  createWaterLog,
  deleteMealLog,
  estimateFoodItem,
  fetchBarcodeFood,
  fetchNutritionSummary,
  fetchRecipes,
  fetchWeeklyNutritionAnalysis,
  generateNutritionGoalRecommendation,
  parseNutritionText,
  searchFoodItems,
  updateNutritionProfile,
  type FoodItemInput,
  type MealLogInput,
  type NutritionGoalRecommendation,
  type NutritionGoalSetupInput,
  type NutritionProfileInput
} from "../../core/api/client";
import type { FoodAnalysisItem, FoodItem, MealLog, MealType, NutritionTotals, ParsedTextFoodItem, Recipe } from "../../core/models/types";

type Tab = "diary" | "add" | "analysis" | "goals";
type AddMode = "search" | "barcode" | "text" | "photo" | "manual" | "recipe";

const mealOrder: MealType[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACK", "PRE_WORKOUT", "POST_WORKOUT"];
const mealLabels: Record<MealType, string> = {
  BREAKFAST: "Frühstück",
  LUNCH: "Mittagessen",
  DINNER: "Abendessen",
  SNACK: "Snacks",
  PRE_WORKOUT: "Pre-Workout",
  POST_WORKOUT: "Post-Workout"
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const toDateTime = (date: string) => `${date}T12:00:00.000Z`;
const numberValue = (value: string | number | null | undefined) => Number(String(value ?? "0").replace(",", ".")) || 0;
const optionalNumberValue = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};
const clampPercent = (value: number, target: number) => Math.max(0, Math.min(100, target > 0 ? (value / target) * 100 : 0));
const kcal = (value: number) => `${Math.round(value)} kcal`;
const grams = (value: number) => `${Math.round(value)} g`;

function macroLine(totals: Pick<NutritionTotals, "proteinGrams" | "carbsGrams" | "fatGrams">) {
  return `P ${grams(totals.proteinGrams)} · KH ${grams(totals.carbsGrams)} · F ${grams(totals.fatGrams)}`;
}

function foodNutrition(food: FoodItem, amountGrams: number) {
  const scale = amountGrams / 100;
  return {
    calories: Math.round(food.caloriesPer100g * scale),
    proteinGrams: Math.round(food.proteinPer100g * scale * 10) / 10,
    carbsGrams: Math.round(food.carbsPer100g * scale * 10) / 10,
    fatGrams: Math.round(food.fatPer100g * scale * 10) / 10,
    fiberGrams: Math.round((food.fiberPer100g ?? 0) * scale * 10) / 10
  };
}

function sumMealLogs(logs: MealLog[]) {
  return logs.flatMap((log) => log.items).reduce((sum, item) => ({
    calories: sum.calories + item.calories,
    proteinGrams: sum.proteinGrams + item.proteinGrams,
    carbsGrams: sum.carbsGrams + item.carbsGrams,
    fatGrams: sum.fatGrams + item.fatGrams,
    fiberGrams: sum.fiberGrams + item.fiberGrams
  }), { calories: 0, proteinGrams: 0, carbsGrams: 0, fatGrams: 0, fiberGrams: 0 });
}

function insightFor(summary: Awaited<ReturnType<typeof fetchNutritionSummary>>) {
  if (summary.remaining.calories < -150) return `Du bist ${kcal(Math.abs(summary.remaining.calories))} über deinem Tagesziel. Morgen etwas ruhiger bei Fett oder Carbs.`;
  if (summary.remaining.proteinGrams > 35) return `Noch etwa ${grams(summary.remaining.proteinGrams)} Protein offen. Eine proteinreiche Mahlzeit passt gut.`;
  if (summary.remaining.calories > 500) return `Noch ${kcal(summary.remaining.calories)} übrig. Plane eine vollständige Mahlzeit statt nur Snacks.`;
  return "Du bist nah am Tagesziel. Halte Protein stabil und prüfe die Portionen vor dem Speichern.";
}

function Confidence({ value }: { value: number | null | undefined }) {
  const label = value === null || value === undefined ? "Estimate" : value >= 0.78 ? "High" : value >= 0.55 ? "Medium" : "Low";
  return <span className="confidence-pill">{label}</span>;
}

function MacroBar({ label, value, target }: { label: string; value: number; target: number }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{grams(value)}</strong>
      <progress max={100} value={clampPercent(value, target)} />
      <small>{grams(Math.max(0, target - value))} übrig</small>
    </article>
  );
}

function Onboarding({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<NutritionGoalSetupInput>({
    age: 25,
    gender: "male",
    heightCm: 180,
    weightKg: 82,
    activityLevel: "moderate",
    trainingFrequency: 4,
    goalType: "Lean Bulk",
    targetWeightKg: null,
    timeframeWeeks: null
  });
  const [recommendation, setRecommendation] = useState<NutritionGoalRecommendation | null>(null);
  const [customPlan, setCustomPlan] = useState(false);

  const recommendMutation = useMutation({
    mutationFn: generateNutritionGoalRecommendation,
    onSuccess: (result) => {
      setRecommendation(result.recommendation);
      setCustomPlan(false);
    }
  });

  const applyMutation = useMutation({
    mutationFn: applyNutritionGoals,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["nutrition"] });
      onDone();
    }
  });

  const review = recommendation;

  function updateReview(key: keyof NutritionGoalRecommendation, value: number) {
    if (!review) return;
    setRecommendation({ ...review, [key]: value, source: "CUSTOM" });
    setCustomPlan(true);
  }

  return (
    <section className="page nutrition-page">
      <p className="eyebrow">Nutrition Setup</p>
      <div className="nutrition-hero">
        <div>
          <h1>Ernährungsziel festlegen</h1>
          <p>Trage deine Werte ein. Der Finish-Button gibt sie an die KI und erstellt danach einen überprüfbaren Plan.</p>
        </div>
        <span><Bot size={16} /> AI Goal Setup</span>
      </div>

      <div className="nutrition-onboarding">
        <article className="nutrition-panel">
          <div className="section-heading">
            <div>
              <h2>Deine Daten</h2>
              <p>Diese Werte gehen auch in die späteren Nutrition Analytics ein.</p>
            </div>
          </div>
          <div className="food-editor-grid">
            <label>Alter<input inputMode="numeric" value={form.age} onChange={(event) => setForm({ ...form, age: numberValue(event.target.value) })} /></label>
            <label>Geschlecht<select value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value as NutritionGoalSetupInput["gender"] })}><option value="male">Männlich</option><option value="female">Weiblich</option><option value="diverse">Divers</option></select></label>
            <label>Größe cm<input inputMode="decimal" value={form.heightCm} onChange={(event) => setForm({ ...form, heightCm: numberValue(event.target.value) })} /></label>
            <label>Gewicht kg<input inputMode="decimal" value={form.weightKg} onChange={(event) => setForm({ ...form, weightKg: numberValue(event.target.value) })} /></label>
            <label>Aktivität<select value={form.activityLevel} onChange={(event) => setForm({ ...form, activityLevel: event.target.value as NutritionGoalSetupInput["activityLevel"] })}><option value="low">Niedrig</option><option value="moderate">Moderat</option><option value="high">Hoch</option><option value="athlete">Athletisch</option></select></label>
            <label>Training/Woche<input inputMode="numeric" value={form.trainingFrequency} onChange={(event) => setForm({ ...form, trainingFrequency: numberValue(event.target.value) })} /></label>
            <label>Ziel<select value={form.goalType} onChange={(event) => setForm({ ...form, goalType: event.target.value as NutritionGoalSetupInput["goalType"] })}><option>Cut</option><option>Maintain</option><option>Lean Bulk</option><option>Bulk</option></select></label>
            <label>Zielgewicht kg<input inputMode="decimal" value={form.targetWeightKg ?? ""} onChange={(event) => setForm({ ...form, targetWeightKg: optionalNumberValue(event.target.value) })} /></label>
            <label>Zeitraum Wochen<input inputMode="numeric" value={form.timeframeWeeks ?? ""} onChange={(event) => setForm({ ...form, timeframeWeeks: optionalNumberValue(event.target.value) })} /></label>
          </div>
          <button disabled={recommendMutation.isPending} onClick={() => recommendMutation.mutate(form)} type="button">
            <Sparkles size={18} /> Finish
          </button>
          {recommendMutation.error ? <p className="error">{recommendMutation.error instanceof Error ? recommendMutation.error.message : "AI Setup fehlgeschlagen"}</p> : null}
        </article>

        <article className="nutrition-panel ai-review-panel">
          <div className="section-heading">
            <div>
              <h2>Review</h2>
              <p>{review ? "AI-Empfehlung prüfen, manuell anpassen und speichern." : "Nach Finish erscheint hier dein Vorschlag."}</p>
            </div>
          </div>
          {review ? (
            <>
              <div className="goal-review-grid">
                <label>Kalorien<input inputMode="numeric" value={review.dailyCaloriesTarget} onChange={(event) => updateReview("dailyCaloriesTarget", numberValue(event.target.value))} /></label>
                <label>Protein<input inputMode="numeric" value={review.proteinGramsTarget} onChange={(event) => updateReview("proteinGramsTarget", numberValue(event.target.value))} /></label>
                <label>Carbs<input inputMode="numeric" value={review.carbsGramsTarget} onChange={(event) => updateReview("carbsGramsTarget", numberValue(event.target.value))} /></label>
                <label>Fett<input inputMode="numeric" value={review.fatGramsTarget} onChange={(event) => updateReview("fatGramsTarget", numberValue(event.target.value))} /></label>
              </div>
              <p className="notice">{review.explanation}</p>
              <div className="split-actions">
                <button disabled={applyMutation.isPending} onClick={() => applyMutation.mutate({ onboarding: form, recommendation: review, isAiOptimized: !customPlan })} type="button">
                  <Check size={18} /> Plan speichern
                </button>
                <button className="secondary-button" onClick={() => setCustomPlan(true)} type="button">
                  <Settings size={18} /> Custom Plan
                </button>
              </div>
            </>
          ) : (
            <div className="empty-state">Noch keine Empfehlung berechnet.</div>
          )}
        </article>
      </div>
    </section>
  );
}

function AddFoodPanel({ date, mealType, setMealType, onSaved }: { date: string; mealType: MealType; setMealType: (type: MealType) => void; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<AddMode>("search");
  const [query, setQuery] = useState("");
  const [gramsValue, setGramsValue] = useState("100");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [barcode, setBarcode] = useState("");
  const [textInput, setTextInput] = useState("500g Magerquark, eine Banane, 50g Haferflocken");
  const [textReview, setTextReview] = useState<ParsedTextFoodItem[]>([]);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [analysisItems, setAnalysisItems] = useState<FoodAnalysisItem[]>([]);
  const [manual, setManual] = useState<FoodItemInput>({ name: "", brand: null, barcode: null, caloriesPer100g: 0, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0, fiberPer100g: 0, sugarPer100g: null, saltPer100g: null });
  const [recipeName, setRecipeName] = useState("");
  const [recipeServings, setRecipeServings] = useState("1");
  const [recipeIngredients, setRecipeIngredients] = useState<{ foodItem: FoodItem; amountGrams: number }[]>([]);

  const foodsQuery = useQuery({
    queryKey: ["nutrition", "foods", query],
    queryFn: () => searchFoodItems(query),
    enabled: query.trim().length >= 1
  });
  const recipesQuery = useQuery({ queryKey: ["nutrition", "recipes"], queryFn: fetchRecipes });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["nutrition"] });
    onSaved();
  };

  const mealMutation = useMutation({ mutationFn: createMealLog, onSuccess: invalidate });
  const estimateMutation = useMutation({
    mutationFn: estimateFoodItem,
    onSuccess: (result) => {
      setSelectedFood(result.foodItem);
      setQuery(result.foodItem.name);
    }
  });
  const barcodeMutation = useMutation({
    mutationFn: fetchBarcodeFood,
    onSuccess: (result) => {
      setSelectedFood(result.foodItem);
      setMode("search");
      setQuery(result.foodItem.name);
    }
  });
  const textMutation = useMutation({
    mutationFn: parseNutritionText,
    onSuccess: (result) => setTextReview(result.items)
  });
  const foodMutation = useMutation({
    mutationFn: createFoodItem,
    onSuccess: (result) => {
      setSelectedFood(result.foodItem);
      setQuery(result.foodItem.name);
      queryClient.invalidateQueries({ queryKey: ["nutrition", "foods"] });
    }
  });
  const photoMutation = useMutation({
    mutationFn: (imageDataUrl: string) => analyzeNutritionPhoto(imageDataUrl, mealType),
    onSuccess: (result) => {
      setAnalysisId(result.analysisId);
      setAnalysisItems(result.result.items);
    }
  });
  const confirmPhotoMutation = useMutation({
    mutationFn: () => confirmNutritionAnalysis(analysisId ?? "", { loggedAt: toDateTime(date), mealType, items: analysisItems }),
    onSuccess: invalidate
  });
  const recipeMutation = useMutation({
    mutationFn: createRecipe,
    onSuccess: async () => {
      setRecipeIngredients([]);
      setRecipeName("");
      await queryClient.invalidateQueries({ queryKey: ["nutrition", "recipes"] });
      await invalidate();
    }
  });

  const foods = foodsQuery.data?.foodItems ?? [];
  const recipes = recipesQuery.data?.recipes ?? [];

  function logFood(food: FoodItem, amount = numberValue(gramsValue), source: MealLogInput["items"][number]["source"] = "MANUAL") {
    mealMutation.mutate({ loggedAt: toDateTime(date), mealType, items: [{ foodItemId: food.id, amountGrams: amount, source }] });
  }

  function saveTextReview() {
    mealMutation.mutate({
      loggedAt: toDateTime(date),
      mealType,
      notes: "AI Text Review",
      items: textReview.map((item) => ({ foodItemId: item.foodItem.id, displayName: item.displayName, amountGrams: item.amountGrams, source: "MANUAL", confidence: item.confidence }))
    });
  }

  function logRecipe(recipe: Recipe) {
    mealMutation.mutate({ loggedAt: toDateTime(date), mealType, items: [{ recipeId: recipe.id, amountGrams: 1, source: "RECIPE" }] });
  }

  function saveRecipe(logAfterSave: boolean) {
    recipeMutation.mutate({
      name: recipeName.trim(),
      servings: Math.max(1, Math.round(numberValue(recipeServings))),
      notes: null,
      ingredients: recipeIngredients.map((ingredient) => ({ foodItemId: ingredient.foodItem.id, amountGrams: ingredient.amountGrams }))
    }, {
      onSuccess: async (result) => {
        if (logAfterSave) {
          await createMealLog({ loggedAt: toDateTime(date), mealType, items: [{ recipeId: result.recipe.id, amountGrams: 1, source: "RECIPE" }] });
        }
        setRecipeIngredients([]);
        setRecipeName("");
        await invalidate();
      }
    });
  }

  function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setPhotoPreview(dataUrl);
      photoMutation.mutate(dataUrl);
    };
    reader.readAsDataURL(file);
  }

  const addMethods: { mode: AddMode; label: string; icon: ReactNode }[] = [
    { mode: "search", label: "Suche", icon: <Search size={17} /> },
    { mode: "barcode", label: "Barcode", icon: <QrCode size={17} /> },
    { mode: "text", label: "AI Text", icon: <Sparkles size={17} /> },
    { mode: "photo", label: "Foto", icon: <Camera size={17} /> },
    { mode: "manual", label: "Manuell", icon: <Plus size={17} /> },
    { mode: "recipe", label: "Rezept-Macher", icon: <Utensils size={17} /> }
  ];

  return (
    <div className="add-food-layout">
      <article className="nutrition-panel">
        <div className="section-heading">
          <div>
            <h2>Food hinzufügen</h2>
            <p>YAZIO-artiger Add-Flow mit Review vor dem Speichern.</p>
          </div>
        </div>
        <div className="nutrition-form-grid">
          <label>Mahlzeit<select value={mealType} onChange={(event) => setMealType(event.target.value as MealType)}>{mealOrder.map((type) => <option key={type} value={type}>{mealLabels[type]}</option>)}</select></label>
        </div>
        <div className="add-method-grid">
          {addMethods.map((method) => <button className={mode === method.mode ? "active" : ""} key={method.mode} onClick={() => setMode(method.mode)} type="button">{method.icon}{method.label}</button>)}
        </div>
      </article>

      {mode === "search" ? (
        <article className="nutrition-panel">
          <div className="nutrition-form-grid">
            <label>Lebensmittel<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Magerquark, Banane, Whey..." /></label>
            <label>Menge g<input inputMode="decimal" value={gramsValue} onChange={(event) => setGramsValue(event.target.value)} /></label>
            <button disabled={!selectedFood || mealMutation.isPending} onClick={() => selectedFood && logFood(selectedFood)} type="button"><Plus size={18} /> Eintragen</button>
          </div>
          <div className="food-result-list">
            {foods.map((food) => {
              const preview = foodNutrition(food, numberValue(gramsValue));
              return (
                <button className={selectedFood?.id === food.id ? "food-result active" : "food-result"} key={food.id} onClick={() => setSelectedFood(food)} type="button">
                  <strong>{food.name}</strong>
                  <span>{food.brand ? `${food.brand} · ` : ""}{Math.round(food.caloriesPer100g)} kcal / 100 g</span>
                  <small>{kcal(preview.calories)} für {grams(numberValue(gramsValue))} · {macroLine(preview)}</small>
                </button>
              );
            })}
          </div>
          {query.trim().length >= 2 ? <button className="secondary-action" disabled={estimateMutation.isPending} onClick={() => estimateMutation.mutate(query)} type="button"><Sparkles size={16} /> AI-Nährwerte holen und cachen</button> : null}
        </article>
      ) : null}

      {mode === "barcode" ? (
        <article className="nutrition-panel">
          <div className="nutrition-form-grid">
            <label>Barcode<input inputMode="numeric" value={barcode} onChange={(event) => setBarcode(event.target.value)} placeholder="z.B. 400..." /></label>
            <label>Menge g<input inputMode="decimal" value={gramsValue} onChange={(event) => setGramsValue(event.target.value)} /></label>
            <button disabled={barcodeMutation.isPending || barcode.length < 6} onClick={() => barcodeMutation.mutate(barcode)} type="button"><QrCode size={18} /> Produkt suchen</button>
          </div>
          {barcodeMutation.error ? <p className="error">{barcodeMutation.error instanceof Error ? barcodeMutation.error.message : "Barcode nicht gefunden"}</p> : null}
        </article>
      ) : null}

      {mode === "text" ? (
        <article className="nutrition-panel">
          <textarea value={textInput} onChange={(event) => setTextInput(event.target.value)} rows={4} />
          <button disabled={textMutation.isPending} onClick={() => textMutation.mutate(textInput)} type="button"><Sparkles size={18} /> In Foods aufteilen</button>
          {textReview.length > 0 ? (
            <>
              <p className="notice">AI estimate - bitte Mengen und Lebensmittel prüfen.</p>
              <div className="analysis-editor">
                {textReview.map((item, index) => (
                  <div className="analysis-row compact-analysis-row" key={`${item.displayName}-${index}`}>
                    <strong>{item.displayName}</strong>
                    <span>{grams(item.amountGrams)}</span>
                    <span>{kcal(item.calories)}</span>
                    <span>P {grams(item.proteinGrams)}</span>
                    <span>KH {grams(item.carbsGrams)}</span>
                    <span>F {grams(item.fatGrams)}</span>
                    <Confidence value={item.confidence} />
                  </div>
                ))}
              </div>
              <button disabled={mealMutation.isPending} onClick={saveTextReview} type="button"><Save size={18} /> Mahlzeit speichern</button>
            </>
          ) : null}
        </article>
      ) : null}

      {mode === "photo" ? (
        <article className="nutrition-panel">
          <label className="upload-action"><Camera size={18} /> Foto hochladen<input accept="image/*" capture="environment" onChange={onPhotoChange} type="file" /></label>
          {photoPreview ? <img alt="Meal preview" className="meal-photo-preview" src={photoPreview} /> : null}
          {analysisItems.length > 0 ? (
            <>
              <p className="notice">AI estimate - bitte Portionen vor dem Speichern prüfen.</p>
              <div className="analysis-editor">
                {analysisItems.map((item, index) => (
                  <div className="analysis-row" key={`${item.name}-${index}`}>
                    <label>Name<input value={item.name} onChange={(event) => setAnalysisItems((items) => items.map((entry, entryIndex) => entryIndex === index ? { ...entry, name: event.target.value } : entry))} /></label>
                    <label>g<input inputMode="decimal" value={item.estimatedAmountGrams} onChange={(event) => setAnalysisItems((items) => items.map((entry, entryIndex) => entryIndex === index ? { ...entry, estimatedAmountGrams: numberValue(event.target.value) } : entry))} /></label>
                    <label>kcal<input inputMode="decimal" value={item.calories} onChange={(event) => setAnalysisItems((items) => items.map((entry, entryIndex) => entryIndex === index ? { ...entry, calories: numberValue(event.target.value) } : entry))} /></label>
                    <label>P<input inputMode="decimal" value={item.proteinGrams} onChange={(event) => setAnalysisItems((items) => items.map((entry, entryIndex) => entryIndex === index ? { ...entry, proteinGrams: numberValue(event.target.value) } : entry))} /></label>
                    <label>KH<input inputMode="decimal" value={item.carbsGrams} onChange={(event) => setAnalysisItems((items) => items.map((entry, entryIndex) => entryIndex === index ? { ...entry, carbsGrams: numberValue(event.target.value) } : entry))} /></label>
                    <label>F<input inputMode="decimal" value={item.fatGrams} onChange={(event) => setAnalysisItems((items) => items.map((entry, entryIndex) => entryIndex === index ? { ...entry, fatGrams: numberValue(event.target.value) } : entry))} /></label>
                    <Confidence value={item.confidence} />
                    <button className="small-link" onClick={() => setAnalysisItems((items) => items.filter((_, entryIndex) => entryIndex !== index))} type="button"><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
              <button disabled={confirmPhotoMutation.isPending || !analysisId} onClick={() => confirmPhotoMutation.mutate()} type="button"><Save size={18} /> Save Meal</button>
            </>
          ) : null}
        </article>
      ) : null}

      {mode === "manual" ? (
        <article className="nutrition-panel">
          <div className="food-editor-grid">
            <label>Name<input value={manual.name} onChange={(event) => setManual({ ...manual, name: event.target.value })} /></label>
            <label>Marke optional<input value={manual.brand ?? ""} onChange={(event) => setManual({ ...manual, brand: event.target.value || null })} /></label>
            <label>Barcode optional<input value={manual.barcode ?? ""} onChange={(event) => setManual({ ...manual, barcode: event.target.value || null })} /></label>
            <label>kcal/100g<input inputMode="decimal" value={manual.caloriesPer100g} onChange={(event) => setManual({ ...manual, caloriesPer100g: numberValue(event.target.value) })} /></label>
            <label>Protein<input inputMode="decimal" value={manual.proteinPer100g} onChange={(event) => setManual({ ...manual, proteinPer100g: numberValue(event.target.value) })} /></label>
            <label>Carbs<input inputMode="decimal" value={manual.carbsPer100g} onChange={(event) => setManual({ ...manual, carbsPer100g: numberValue(event.target.value) })} /></label>
            <label>Fett<input inputMode="decimal" value={manual.fatPer100g} onChange={(event) => setManual({ ...manual, fatPer100g: numberValue(event.target.value) })} /></label>
            <label>Fiber<input inputMode="decimal" value={manual.fiberPer100g ?? ""} onChange={(event) => setManual({ ...manual, fiberPer100g: event.target.value ? numberValue(event.target.value) : null })} /></label>
          </div>
          <button disabled={foodMutation.isPending || !manual.name.trim()} onClick={() => foodMutation.mutate(manual)} type="button"><Save size={18} /> Lebensmittel speichern</button>
        </article>
      ) : null}

      {mode === "recipe" ? (
        <article className="nutrition-panel">
          <div className="template-grid">
            {recipes.map((recipe) => (
              <button className="template-card" key={recipe.id} onClick={() => logRecipe(recipe)} type="button">
                <strong>{recipe.name}</strong>
                <span>{kcal(recipe.nutrition.perServing.calories)} · {macroLine(recipe.nutrition.perServing)}</span>
                <small>{recipe.ingredients.map((ingredient) => ingredient.foodItem.name).join(", ")}</small>
              </button>
            ))}
          </div>
          <div className="recipe-summary-strip">
            <label>Rezeptname<input value={recipeName} onChange={(event) => setRecipeName(event.target.value)} placeholder="Protein Bowl" /></label>
            <label>Portionen<input inputMode="numeric" value={recipeServings} onChange={(event) => setRecipeServings(event.target.value)} /></label>
            <button disabled={!recipeName.trim() || recipeIngredients.length === 0} onClick={() => saveRecipe(false)} type="button"><Save size={18} /> Speichern</button>
          </div>
          <div className="nutrition-form-grid">
            <label>Zutat suchen<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
            <label>Gramm<input inputMode="decimal" value={gramsValue} onChange={(event) => setGramsValue(event.target.value)} /></label>
            <button disabled={!selectedFood} onClick={() => selectedFood && setRecipeIngredients((items) => [...items, { foodItem: selectedFood, amountGrams: numberValue(gramsValue) }])} type="button"><Plus size={18} /> Zutat</button>
            <button className="secondary-button" disabled={!recipeName.trim() || recipeIngredients.length === 0} onClick={() => saveRecipe(true)} type="button"><Utensils size={18} /> Speichern & loggen</button>
          </div>
          <div className="ingredient-entry-list">
            {recipeIngredients.map((ingredient, index) => {
              const nutrition = foodNutrition(ingredient.foodItem, ingredient.amountGrams);
              return (
                <div className="ingredient-entry-row" key={`${ingredient.foodItem.id}-${index}`}>
                  <div><strong>{ingredient.foodItem.name}</strong><span>{grams(ingredient.amountGrams)} · {kcal(nutrition.calories)} · {macroLine(nutrition)}</span></div>
                  <button className="small-link" onClick={() => setRecipeIngredients((items) => items.filter((_, entryIndex) => entryIndex !== index))} type="button"><Trash2 size={15} /></button>
                </div>
              );
            })}
          </div>
        </article>
      ) : null}
    </div>
  );
}

export default function NutritionPage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayIso());
  const [tab, setTab] = useState<Tab>("diary");
  const [mealType, setMealType] = useState<MealType>("BREAKFAST");
  const [forceSetup, setForceSetup] = useState(false);
  const [goalDraft, setGoalDraft] = useState<NutritionProfileInput | null>(null);
  const [weightInput, setWeightInput] = useState("");

  const summaryQuery = useQuery({ queryKey: ["nutrition", "summary", date], queryFn: () => fetchNutritionSummary(date) });
  const weeklyQuery = useQuery({ queryKey: ["nutrition", "weekly", date], queryFn: () => fetchWeeklyNutritionAnalysis(date), enabled: tab === "analysis" });
  const deleteMealMutation = useMutation({ mutationFn: deleteMealLog, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["nutrition"] }) });
  const waterMutation = useMutation({ mutationFn: createWaterLog, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["nutrition"] }) });
  const weightMutation = useMutation({ mutationFn: createBodyWeightLog, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["nutrition"] }) });
  const profileMutation = useMutation({ mutationFn: updateNutritionProfile, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["nutrition"] }) });

  const summary = summaryQuery.data;
  const profile = summary?.profile;
  const groupedMeals = useMemo(() => {
    const grouped: Record<MealType, MealLog[]> = {
      BREAKFAST: [],
      LUNCH: [],
      DINNER: [],
      SNACK: [],
      PRE_WORKOUT: [],
      POST_WORKOUT: []
    };
    for (const meal of summary?.mealLogs ?? []) grouped[meal.mealType].push(meal);
    return grouped;
  }, [summary?.mealLogs]);

  if (summaryQuery.isLoading) return <section className="page nutrition-page"><p className="muted">Nutrition wird geladen...</p></section>;
  if (summaryQuery.error || !summary) return <section className="page nutrition-page"><p className="error">{summaryQuery.error instanceof Error ? summaryQuery.error.message : "Nutrition konnte nicht geladen werden"}</p></section>;
  if (!summary.profile.setupCompletedAt || forceSetup) return <Onboarding onDone={() => setForceSetup(false)} />;

  const calorieProgress = clampPercent(summary.totals.calories, summary.profile.dailyCaloriesTarget);
  const waterProgress = clampPercent(summary.waterTotalMl, summary.profile.waterMlTarget);
  const goalsDraft = goalDraft ?? {
    dailyCaloriesTarget: summary.profile.dailyCaloriesTarget,
    proteinGramsTarget: summary.profile.proteinGramsTarget,
    carbsGramsTarget: summary.profile.carbsGramsTarget,
    fatGramsTarget: summary.profile.fatGramsTarget,
    fiberGramsTarget: summary.profile.fiberGramsTarget,
    waterMlTarget: summary.profile.waterMlTarget,
    goalType: summary.profile.goalType as NutritionProfileInput["goalType"],
    isAiOptimized: summary.profile.isAiOptimized,
    bodyWeightGoalKg: summary.profile.bodyWeightGoalKg,
    targetTimeframeWeeks: summary.profile.targetTimeframeWeeks
  };

  function shiftDate(days: number) {
    const next = new Date(`${date}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + days);
    setDate(next.toISOString().slice(0, 10));
  }

  return (
    <section className="page nutrition-page">
      <p className="eyebrow">Ernährung</p>
      <div className="nutrition-hero">
        <div>
          <h1>Food Diary</h1>
          <p>Kalorien, Makros, Wasser, Gewicht und AI-Insights in einem Tracker.</p>
        </div>
        <span><Sparkles size={16} /> AI Nutrition</span>
      </div>

      <div className="nutrition-date-row">
        <button className="small-link" onClick={() => shiftDate(-1)} type="button"><ChevronLeft size={18} /></button>
        <input className="date-picker" value={date} onChange={(event) => setDate(event.target.value)} type="date" />
        <button className="small-link" onClick={() => shiftDate(1)} type="button"><ChevronRight size={18} /></button>
      </div>

      <div className="tab-row nutrition-tabs" role="tablist">
        <button className={tab === "diary" ? "active" : ""} onClick={() => setTab("diary")} type="button"><Flame size={16} /> Tagebuch</button>
        <button className={tab === "add" ? "active" : ""} onClick={() => setTab("add")} type="button"><Plus size={16} /> Food</button>
        <button className={tab === "analysis" ? "active" : ""} onClick={() => setTab("analysis")} type="button"><BarChart3 size={16} /> Analyse</button>
        <button className={tab === "goals" ? "active" : ""} onClick={() => setTab("goals")} type="button"><Goal size={16} /> Ziele</button>
      </div>

      {tab === "diary" ? (
        <>
          <div className="nutrition-dashboard">
            <article className="calorie-card">
              <div className="daily-calorie-ring" style={{ "--progress": `${calorieProgress}%` } as CSSProperties}>
                <span>gegessen</span>
                <strong>{Math.round(summary.totals.calories)}</strong>
                <small>von {summary.profile.dailyCaloriesTarget} kcal</small>
              </div>
              <div>
                <span className="stat-label">Übrig</span>
                <strong>{kcal(summary.remaining.calories)}</strong>
                <p>{macroLine(summary.totals)} · Fiber {grams(summary.totals.fiberGrams)}</p>
              </div>
            </article>
            <article className="ai-insight-card">
              <span className="ai-badge"><Bot size={15} /> Smart Insight</span>
              <p>{insightFor(summary)}</p>
              <small>{profile?.isAiOptimized ? "AI-optimierter Plan" : "Custom Plan"} · Ziel: {profile?.goalType}</small>
            </article>
          </div>

          <div className="macro-progress-grid">
            <MacroBar label="Protein" value={summary.totals.proteinGrams} target={summary.profile.proteinGramsTarget} />
            <MacroBar label="Carbs" value={summary.totals.carbsGrams} target={summary.profile.carbsGramsTarget} />
            <MacroBar label="Fett" value={summary.totals.fatGrams} target={summary.profile.fatGramsTarget} />
            <MacroBar label="Fiber" value={summary.totals.fiberGrams} target={summary.profile.fiberGramsTarget} />
          </div>

          <div className="nutrition-dashboard">
            <article className="nutrition-panel water-card">
              <div className="section-heading">
                <div><h2>Wasser</h2><p>{summary.waterTotalMl} ml von {summary.profile.waterMlTarget} ml</p></div>
                <Droplets size={22} />
              </div>
              <progress max={100} value={waterProgress} />
              <div className="split-actions">
                {[250, 500].map((amount) => <button key={amount} onClick={() => waterMutation.mutate({ loggedAt: new Date().toISOString(), amountMl: amount })} type="button">+{amount} ml</button>)}
              </div>
            </article>
            <article className="nutrition-panel">
              <div className="section-heading">
                <div><h2>Gewicht</h2><p>{summary.latestWeightKg ? `${summary.latestWeightKg} kg heute` : "Noch kein Eintrag"}</p></div>
                <Weight size={22} />
              </div>
              <div className="nutrition-form-grid">
                <label>kg<input inputMode="decimal" value={weightInput} onChange={(event) => setWeightInput(event.target.value)} /></label>
                <button disabled={!weightInput || weightMutation.isPending} onClick={() => weightMutation.mutate({ loggedAt: new Date().toISOString(), weightKg: numberValue(weightInput) })} type="button"><Save size={18} /> Speichern</button>
              </div>
            </article>
          </div>

          <div className="meal-list structured-meals">
            {mealOrder.map((type) => {
              const meals = groupedMeals[type];
              const totals = sumMealLogs(meals);
              return (
                <article className="meal-panel" key={type}>
                  <div className="meal-panel-head">
                    <div>
                      <h2>{mealLabels[type]}</h2>
                      <p>{kcal(totals.calories)} · {macroLine(totals)}</p>
                    </div>
                    <button className="secondary-action" onClick={() => { setMealType(type); setTab("add"); }} type="button"><Plus size={16} /> Food</button>
                  </div>
                  {meals.length === 0 ? <p className="muted">Noch nichts geloggt.</p> : null}
                  {meals.map((meal) => (
                    <div className="meal-entry" key={meal.id}>
                      <div>
                        {meal.items.map((item) => (
                          <p key={item.id}>
                            <strong>{item.displayName}</strong> · {item.recipeId ? `${item.amountGrams} Port.` : grams(item.amountGrams)} · {kcal(item.calories)}
                            <small>{macroLine(item)} · {item.source}</small>
                          </p>
                        ))}
                      </div>
                      <button className="small-link" disabled={deleteMealMutation.isPending} onClick={() => deleteMealMutation.mutate(meal.id)} type="button"><Trash2 size={15} /></button>
                    </div>
                  ))}
                </article>
              );
            })}
          </div>

          <button className="nutrition-fab" onClick={() => setTab("add")} type="button" aria-label="Food hinzufügen"><Plus size={24} /></button>
        </>
      ) : null}

      {tab === "add" ? <AddFoodPanel date={date} mealType={mealType} setMealType={setMealType} onSaved={() => setTab("diary")} /> : null}

      {tab === "analysis" ? (
        <article className="nutrition-panel">
          <div className="section-heading">
            <div><h2>Weekly Nutrition Analysis</h2><p>7-Tage-Schnitt mit Gewichtstrend und AI-Anpassungsvorschlag.</p></div>
            <Activity size={22} />
          </div>
          {weeklyQuery.data ? (
            <>
              <div className="weekly-grid">
                <div><span>Kalorien</span><strong>{kcal(weeklyQuery.data.averages.calories)}</strong></div>
                <div><span>Protein</span><strong>{grams(weeklyQuery.data.averages.proteinGrams)}</strong></div>
                <div><span>Carbs</span><strong>{grams(weeklyQuery.data.averages.carbsGrams)}</strong></div>
                <div><span>Fett</span><strong>{grams(weeklyQuery.data.averages.fatGrams)}</strong></div>
                <div><span>Compliance</span><strong>{weeklyQuery.data.complianceScore}%</strong></div>
                <div><span>Gewicht</span><strong>{weeklyQuery.data.weightTrendKg === null ? "N/A" : `${weeklyQuery.data.weightTrendKg} kg`}</strong></div>
              </div>
              <p className="notice">{weeklyQuery.data.aiInsight}</p>
              <div className="split-actions">
                <button onClick={() => profileMutation.mutate({ ...goalsDraft, dailyCaloriesTarget: weeklyQuery.data.suggestedAdjustment.calorieTarget, carbsGramsTarget: weeklyQuery.data.suggestedAdjustment.carbsGramsTarget })} type="button">
                  <Sparkles size={18} /> AI-Anpassung übernehmen
                </button>
              </div>
            </>
          ) : <p className="muted">Analyse wird geladen...</p>}
        </article>
      ) : null}

      {tab === "goals" ? (
        <article className="nutrition-panel">
          <div className="section-heading">
            <div><h2>Nutrition Goals</h2><p>Alle Ziele bleiben jederzeit manuell editierbar.</p></div>
            <Dumbbell size={22} />
          </div>
          <div className="food-editor-grid">
            <label>Plan<select value={goalsDraft.goalType} onChange={(event) => setGoalDraft({ ...goalsDraft, goalType: event.target.value as NutritionProfileInput["goalType"], isAiOptimized: false })}><option>Cut</option><option>Maintain</option><option>Lean Bulk</option><option>Bulk</option><option>Custom</option></select></label>
            <label>Kalorien<input inputMode="numeric" value={goalsDraft.dailyCaloriesTarget} onChange={(event) => setGoalDraft({ ...goalsDraft, dailyCaloriesTarget: numberValue(event.target.value), isAiOptimized: false })} /></label>
            <label>Protein<input inputMode="numeric" value={goalsDraft.proteinGramsTarget} onChange={(event) => setGoalDraft({ ...goalsDraft, proteinGramsTarget: numberValue(event.target.value), isAiOptimized: false })} /></label>
            <label>Carbs<input inputMode="numeric" value={goalsDraft.carbsGramsTarget} onChange={(event) => setGoalDraft({ ...goalsDraft, carbsGramsTarget: numberValue(event.target.value), isAiOptimized: false })} /></label>
            <label>Fett<input inputMode="numeric" value={goalsDraft.fatGramsTarget} onChange={(event) => setGoalDraft({ ...goalsDraft, fatGramsTarget: numberValue(event.target.value), isAiOptimized: false })} /></label>
            <label>Fiber<input inputMode="numeric" value={goalsDraft.fiberGramsTarget} onChange={(event) => setGoalDraft({ ...goalsDraft, fiberGramsTarget: numberValue(event.target.value), isAiOptimized: false })} /></label>
            <label>Wasser ml<input inputMode="numeric" value={goalsDraft.waterMlTarget} onChange={(event) => setGoalDraft({ ...goalsDraft, waterMlTarget: numberValue(event.target.value), isAiOptimized: false })} /></label>
            <label>Zielgewicht<input inputMode="decimal" value={goalsDraft.bodyWeightGoalKg ?? ""} onChange={(event) => setGoalDraft({ ...goalsDraft, bodyWeightGoalKg: event.target.value ? numberValue(event.target.value) : null, isAiOptimized: false })} /></label>
          </div>
          <div className="split-actions">
            <button disabled={profileMutation.isPending} onClick={() => profileMutation.mutate(goalsDraft)} type="button"><Save size={18} /> Ziele speichern</button>
            <button className="secondary-button" onClick={() => setForceSetup(true)} type="button"><Sparkles size={18} /> AI Setup neu starten</button>
          </div>
          {summary.profile.aiExplanation ? <p className="notice">{summary.profile.aiExplanation}</p> : null}
        </article>
      ) : null}
    </section>
  );
}
