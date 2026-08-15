import { describe, expect, it } from "vitest";
import type { TrainingPlan } from "../../core/models/types";
import { formatTrainingPlanExport } from "./planExport";

const plan: TrainingPlan = {
  id: "plan-1",
  name: "Stärker & Fitter",
  description: "Drei Einheiten pro Woche",
  isTemplate: false,
  ownerUserId: "user-1",
  deletedAt: null,
  days: [{
    id: "day-1",
    weekday: null,
    title: "Ganzkörper A",
    focus: "Brust und Beine",
    sortOrder: 1,
    exercises: [{
      id: "exercise-1",
      name: "Bankdrücken",
      warmup: { sets: 2, reps: 10, intensity: "leicht" },
      workingSets: 3,
      repRange: { min: 8, max: 12 },
      category: "heavy",
      sortOrder: 1
    }]
  }, {
    id: "day-2",
    weekday: null,
    title: "Pull",
    focus: "Rücken",
    sortOrder: 2,
    exercises: []
  }]
};

describe("formatTrainingPlanExport", () => {
  it("creates a readable plan including warmups and empty days", () => {
    const result = formatTrainingPlanExport(plan);
    expect(result).toContain("Stärker & Fitter\nDrei Einheiten pro Woche");
    expect(result).toContain("Tag 1: Ganzkörper A");
    expect(result).toContain("1. Bankdrücken - 3 Sätze × 8-12 Wdh.");
    expect(result).toContain("Aufwärmen: 2 × 10 Wdh., leicht");
    expect(result).toContain("Tag 2: Pull\nWochentag: Nicht fest eingeplant\nFokus: Rücken\nNoch keine Übungen.");
  });
});
