import { describe, expect, it } from "vitest";
import {
  createExerciseLogs,
  exerciseLogsBelongToDay,
  exerciseLogsSchema,
  isUsefulPlannedSet,
  mapWorkoutLogWeights
} from "../src/modules/workoutLogs/routes.js";

const exerciseId = "00000000-0000-4000-8000-000000000010";
const otherExerciseId = "00000000-0000-4000-8000-000000000011";
const plannedExercise = {
  id: exerciseId,
  name: "Kniebeuge",
  warmupSets: 1,
  workingSets: 3
};

describe("workout log validation", () => {
  it("accepts all supported set types", () => {
    const result = exerciseLogsSchema.safeParse([{
      exerciseId,
      sets: [
        { setType: "warmup", setNumber: 1 },
        { setType: "working", setNumber: 1 },
        { setType: "drop", setNumber: 1 },
        { setType: "failure", setNumber: 1 }
      ]
    }]);

    expect(result.success).toBe(true);
  });

  it("rejects duplicate exercises and duplicate set positions", () => {
    expect(exerciseLogsSchema.safeParse([
      { exerciseId, sets: [{ setType: "working", setNumber: 1 }, { setType: "working", setNumber: 1 }] },
      { exerciseId, sets: [{ setType: "working", setNumber: 2 }] }
    ]).success).toBe(false);
  });

  it("requires a custom name when no planned exercise is referenced", () => {
    expect(exerciseLogsSchema.safeParse([{ sets: [{ setType: "working", setNumber: 1 }] }]).success).toBe(false);
    expect(exerciseLogsSchema.safeParse([{
      substitutionName: "Kurzhantel-Rudern",
      sets: [{ setType: "working", setNumber: 1 }]
    }]).success).toBe(true);
  });

  it("only accepts exercise IDs from the workout day", () => {
    expect(exerciseLogsBelongToDay([
      { exerciseId, sets: [{ setType: "working", setNumber: 1 }] }
    ], [plannedExercise])).toBe(true);
    expect(exerciseLogsBelongToDay([
      { exerciseId: otherExerciseId, sets: [{ setType: "working", setNumber: 1 }] }
    ], [plannedExercise])).toBe(false);
  });

  it("snapshots a planned exercise name by identity rather than submitted position", () => {
    const otherExercise = { ...plannedExercise, id: otherExerciseId, name: "Bankdrücken" };
    const created = createExerciseLogs([
      { exerciseId: otherExerciseId, sets: [{ setType: "working", setNumber: 1 }] }
    ], [plannedExercise, otherExercise]);

    expect(created[0].substitutionName).toBe("Bankdrücken");
  });
});

describe("workout log preset filtering", () => {
  it("only selects useful warmup and working sets within the plan", () => {
    expect(isUsefulPlannedSet(plannedExercise, { setType: "warmup", setNumber: 1, weightKg: 20 })).toBe(true);
    expect(isUsefulPlannedSet(plannedExercise, { setType: "working", setNumber: 3, reps: 8 })).toBe(true);
    expect(isUsefulPlannedSet(plannedExercise, { setType: "working", setNumber: 4, reps: 8 })).toBe(false);
    expect(isUsefulPlannedSet(plannedExercise, { setType: "drop", setNumber: 1, reps: 8 })).toBe(false);
    expect(isUsefulPlannedSet(plannedExercise, { setType: "working", setNumber: 1 })).toBe(false);
  });
});

describe("workout log response mapping", () => {
  it("maps every set weight to a number while preserving null", () => {
    const mapped = mapWorkoutLogWeights({
      id: "log",
      exerciseLogs: [{ sets: [{ weightKg: { toString: () => "82.5" } }, { weightKg: null }] }]
    });

    expect(mapped.exerciseLogs[0].sets.map((set) => set.weightKg)).toEqual([82.5, null]);
  });
});
