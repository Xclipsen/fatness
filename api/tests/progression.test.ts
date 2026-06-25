import { describe, expect, it } from "vitest";
import { calculateProgression } from "../src/modules/progression/progression.js";

describe("calculateProgression", () => {
  it("increases weight when every working set hits the top of the range", () => {
    expect(calculateProgression({ workingSetTarget: 3, repMin: 6, repMax: 10, reps: [10, 10, 10] })).toBe(
      "increase_weight"
    );
  });

  it("keeps the same weight when not every set hits the top", () => {
    expect(calculateProgression({ workingSetTarget: 3, repMin: 6, repMax: 10, reps: [10, 10, 9] })).toBe(
      "same_weight"
    );
    expect(calculateProgression({ workingSetTarget: 3, repMin: 6, repMax: 10, reps: [8, 8, 7] })).toBe(
      "same_weight"
    );
  });

  it("lowers weight when most sets are below the minimum", () => {
    expect(calculateProgression({ workingSetTarget: 3, repMin: 6, repMax: 10, reps: [6, 5, 5] })).toBe(
      "lower_weight"
    );
  });

  it("requires enough working set data", () => {
    expect(calculateProgression({ workingSetTarget: 3, repMin: 6, repMax: 10, reps: [10] })).toBe(
      "not_enough_data"
    );
  });
});

