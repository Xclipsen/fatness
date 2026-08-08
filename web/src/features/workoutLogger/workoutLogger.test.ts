import { describe, expect, it } from "vitest";
import type { ActiveWorkoutDraft } from "../../core/models/types";
import { hasWorkoutEntries, workoutDurationMinutes } from "./WorkoutLoggerPage";

function draftWithSet(set: Partial<ActiveWorkoutDraft["sessionExercises"][number]["sets"][number]>): ActiveWorkoutDraft {
  return {
    version: 2,
    sessionExercises: [{
      sessionExerciseId: "exercise-1",
      sourceExerciseId: "source-1",
      replacedSourceExerciseId: null,
      name: "Bankdrücken",
      sortOrder: 0,
      status: "active",
      notes: null,
      target: { warmupSets: 0, workingSets: 1, repMin: 6, repMax: 10 },
      sets: [{
        sessionSetId: "set-1",
        setType: "working",
        setNumber: 1,
        sortOrder: 0,
        weight: null,
        reps: null,
        rir: null,
        completedAt: null,
        status: "pending",
        ...set
      }]
    }]
  };
}

describe("workoutDurationMinutes", () => {
  it("subtracts the inactivity window from an automatic finish", () => {
    expect(workoutDurationMinutes("2026-08-08T10:00:00.000Z", "2026-08-08T10:55:00.000Z", 15)).toBe(40);
  });

  it("keeps a positive duration for short workouts", () => {
    expect(workoutDurationMinutes("2026-08-08T10:00:00.000Z", "2026-08-08T10:15:00.000Z", 15)).toBe(1);
  });
});

describe("hasWorkoutEntries", () => {
  it("does not auto-finish an untouched workout", () => {
    expect(hasWorkoutEntries(draftWithSet({}), true)).toBe(false);
  });

  it("recognizes completed and partially entered sets", () => {
    expect(hasWorkoutEntries(draftWithSet({ status: "completed" }))).toBe(true);
    expect(hasWorkoutEntries(draftWithSet({ weight: 80 }), true)).toBe(true);
  });
});
