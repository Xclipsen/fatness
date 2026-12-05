import { describe, expect, it } from "vitest";
import { aggregateExerciseProgress, normalizeExerciseName, rangeStart } from "../src/modules/progress/aggregation.js";

describe("exercise progress aggregation", () => {
  it("merges normalized names and calculates working-set metrics", () => {
    const exercises = aggregateExerciseProgress([
      {
        id: "newer",
        performedAt: new Date("2026-08-08T12:00:00.000Z"),
        exerciseLogs: [{
          substitutionName: " Brustpresse ",
          exercise: null,
          sets: [
            { setType: "warmup", weightKg: 30, reps: 10 },
            { setType: "working", weightKg: 80, reps: 10 },
            { setType: "working", weightKg: 75, reps: 12 }
          ]
        }]
      },
      {
        id: "older",
        performedAt: new Date("2026-08-01T12:00:00.000Z"),
        exerciseLogs: [{
          substitutionName: "BRUSTPRESSE",
          exercise: null,
          sets: [{ setType: "working", weightKg: { toString: () => "70" }, reps: 8 }]
        }]
      }
    ], null);

    expect(exercises).toHaveLength(1);
    expect(exercises[0].key).toBe("brustpresse");
    expect(exercises[0].points).toHaveLength(2);
    expect(exercises[0].points[1]).toMatchObject({
      maxWeightKg: 80,
      volumeKg: 1700,
      estimatedOneRepMaxKg: 106.7
    });
  });

  it("keeps different names separate and omits invalid e1RM values", () => {
    const exercises = aggregateExerciseProgress([{
      id: "log",
      performedAt: new Date("2026-08-08T12:00:00.000Z"),
      exerciseLogs: [
        { substitutionName: "Kniebeuge", exercise: null, sets: [{ setType: "working", weightKg: 100, reps: 31 }] },
        { substitutionName: "Beinpresse", exercise: null, sets: [{ setType: "working", weightKg: null, reps: 12 }] }
      ]
    }], null);

    expect(exercises.map((exercise) => exercise.name)).toEqual(["Kniebeuge"]);
    expect(exercises[0].points[0].estimatedOneRepMaxKg).toBeNull();
  });

  it("keeps the exercise selector stable while filtering points by range", () => {
    const exercises = aggregateExerciseProgress([{
      id: "old",
      performedAt: new Date("2025-01-01T12:00:00.000Z"),
      exerciseLogs: [{ substitutionName: "Rudern", exercise: null, sets: [{ setType: "working", weightKg: 60, reps: 10 }] }]
    }], new Date("2026-01-01T00:00:00.000Z"));
    expect(exercises[0].points).toEqual([]);
    expect(rangeStart("4w", new Date("2026-08-10T00:00:00.000Z"))?.toISOString()).toBe("2026-07-13T00:00:00.000Z");
    expect(normalizeExerciseName("  LAT\u00a0 ZUG  ")).toBe("lat zug");
  });
});
