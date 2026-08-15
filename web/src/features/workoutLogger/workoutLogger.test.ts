import { describe, expect, it } from "vitest";
import type { ActiveWorkoutDraft, TrainingScheduleSlot } from "../../core/models/types";
import { hasWorkoutEntries, metricDelta, startDecision, workoutDurationMinutes } from "./WorkoutLoggerPage";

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

describe("metricDelta", () => {
  it("reports increases and decreases independently", () => {
    expect(metricDelta(82.5, 80)).toEqual({ direction: "up", amount: 2.5 });
    expect(metricDelta(8, 10)).toEqual({ direction: "down", amount: 2 });
  });

  it("does not report equal or missing values", () => {
    expect(metricDelta(80, 80)).toBeNull();
    expect(metricDelta(null, 80)).toBeNull();
    expect(metricDelta(80, null)).toBeNull();
  });
});

describe("startDecision", () => {
  const slot = {
    date: "2026-08-12",
    weekday: "wednesday",
    trainingDay: null,
    status: "planned",
    workoutLogId: null
  } satisfies TrainingScheduleSlot;

  it("starts today's planned slot directly and asks for a different day", () => {
    expect(startDecision(slot, "2026-08-12")).toBe("scheduled");
    expect(startDecision(slot, "2026-08-10")).toBe("choose");
  });

  it("treats an unassigned workout as additional", () => {
    expect(startDecision(null, "2026-08-10")).toBe("additional");
  });
});
