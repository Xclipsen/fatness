import { describe, expect, it } from "vitest";
import {
  snapshotActiveWorkoutDraft,
  upgradeLegacyActiveWorkoutDraft
} from "../src/modules/activeWorkout/draft.js";

const exerciseId = "00000000-0000-4000-8000-000000000010";
const day = {
  exercises: [{
    id: exerciseId,
    name: "Kniebeuge",
    sortOrder: 1,
    warmupSets: 1,
    workingSets: 2,
    repMin: 6,
    repMax: 8,
    setPresets: [
      { setType: "warmup", setNumber: 1, weightKg: { toString: () => "40" }, reps: 10, rir: 4 },
      { setType: "working", setNumber: 1, weightKg: { toString: () => "80.5" }, reps: 8, rir: 2 }
    ]
  }]
};

function idSequence() {
  let value = 1;
  return () => `00000000-0000-4000-8000-${String(value++).padStart(12, "0")}`;
}

describe("active workout V2 snapshots", () => {
  it("snapshots exercise targets, configured set counts, presets, and stable IDs", () => {
    const draft = snapshotActiveWorkoutDraft(day, idSequence());

    expect(draft.version).toBe(2);
    expect(draft.sessionExercises).toHaveLength(1);
    expect(draft.sessionExercises[0]).toMatchObject({
      sessionExerciseId: "00000000-0000-4000-8000-000000000001",
      sourceExerciseId: exerciseId,
      replacedSourceExerciseId: null,
      name: "Kniebeuge",
      status: "active",
      notes: null,
      target: { warmupSets: 1, workingSets: 2, repMin: 6, repMax: 8 }
    });
    expect(draft.sessionExercises[0].sets).toEqual([
      expect.objectContaining({
        sessionSetId: "00000000-0000-4000-8000-000000000002",
        setType: "warmup",
        setNumber: 1,
        sortOrder: 0,
        weight: 40,
        reps: 10,
        rir: 4,
        status: "pending"
      }),
      expect.objectContaining({
        sessionSetId: "00000000-0000-4000-8000-000000000003",
        setType: "working",
        setNumber: 1,
        sortOrder: 1,
        weight: 80.5,
        status: "pending"
      }),
      expect.objectContaining({
        sessionSetId: "00000000-0000-4000-8000-000000000004",
        setType: "working",
        setNumber: 2,
        sortOrder: 2,
        weight: null,
        status: "pending"
      })
    ]);
  });

  it("upgrades positional legacy values and completion without losing the session", () => {
    const draft = upgradeLegacyActiveWorkoutDraft(day, {
      sets: {
        "0:working:1": { setType: "working", setNumber: 1, weightKg: 82.5, reps: 7, rir: 1 }
      },
      completedSetKeys: ["0:working:1"],
      completedExerciseKeys: []
    }, idSequence());

    const workingSet = draft.sessionExercises[0].sets[1];
    expect(workingSet).toMatchObject({
      sessionSetId: "00000000-0000-4000-8000-000000000003",
      weight: 82.5,
      reps: 7,
      rir: 1,
      completedAt: null,
      status: "completed"
    });
  });

  it("falls back to a fresh snapshot for malformed legacy data", () => {
    const draft = upgradeLegacyActiveWorkoutDraft(day, { sets: "invalid" }, idSequence());

    expect(draft.sessionExercises[0].sets.every((set) => set.status === "pending")).toBe(true);
  });
});
