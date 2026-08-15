import { describe, expect, it } from "vitest";
import { trainingPlanImportSchema } from "../src/modules/trainingPlan/importSchema.js";

function validImport() {
  return {
    version: 1,
    name: "Oberkörper/Unterkörper",
    description: "Vier Trainingstage",
    days: [{
      title: "Oberkörper A",
      focus: "Brust und Rücken",
      exercises: [{
        name: "Bankdrücken",
        warmupSets: 2,
        warmupReps: 10,
        warmupIntensity: "leicht",
        workingSets: 3,
        repMin: 6,
        repMax: 8,
        category: "heavy"
      }]
    }]
  };
}

describe("trainingPlanImportSchema", () => {
  it("accepts a complete version 1 plan", () => {
    expect(trainingPlanImportSchema.safeParse(validImport()).success).toBe(true);
  });

  it("accepts empty training days that can be completed in the editor", () => {
    const input = validImport();
    input.days.push({ title: "Pull A", focus: "Rücken und Bizeps", exercises: [] });
    expect(trainingPlanImportSchema.safeParse(input).success).toBe(true);
  });

  it("accepts unique weekdays and rejects duplicate assignments", () => {
    const input = validImport();
    Object.assign(input.days[0], { weekday: "monday" });
    input.days.push({ title: "Pull A", focus: "Rücken und Bizeps", exercises: [] });
    Object.assign(input.days[1], { weekday: "monday" });
    expect(trainingPlanImportSchema.safeParse(input).success).toBe(false);
    Object.assign(input.days[1], { weekday: "wednesday" });
    expect(trainingPlanImportSchema.safeParse(input).success).toBe(true);
  });

  it("applies safe defaults for optional exercise metadata", () => {
    const input = validImport();
    const exercise = input.days[0].exercises[0] as Record<string, unknown>;
    delete exercise.warmupSets;
    delete exercise.warmupReps;
    delete exercise.warmupIntensity;
    delete exercise.category;

    const parsed = trainingPlanImportSchema.parse(input);
    expect(parsed.days[0].exercises[0]).toMatchObject({
      warmupSets: 1,
      warmupReps: 10,
      warmupIntensity: "leicht",
      category: "medium"
    });
  });

  it("rejects unknown ownership and database fields", () => {
    expect(trainingPlanImportSchema.safeParse({ ...validImport(), ownerUserId: "other-user" }).success).toBe(false);
    const input = validImport();
    Object.assign(input.days[0].exercises[0], { id: "generated-id" });
    expect(trainingPlanImportSchema.safeParse(input).success).toBe(false);
  });

  it("rejects invalid repetition ranges and oversized plans", () => {
    const invalidRange = validImport();
    invalidRange.days[0].exercises[0].repMin = 12;
    invalidRange.days[0].exercises[0].repMax = 8;
    expect(trainingPlanImportSchema.safeParse(invalidRange).success).toBe(false);

    const tooManyDays = validImport();
    tooManyDays.days = Array.from({ length: 15 }, (_, index) => ({
      ...tooManyDays.days[0],
      title: `Tag ${index + 1}`
    }));
    expect(trainingPlanImportSchema.safeParse(tooManyDays).success).toBe(false);
  });
});
