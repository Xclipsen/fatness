import { describe, expect, it } from "vitest";
import { workoutDurationMinutes } from "./WorkoutLoggerPage";

describe("workoutDurationMinutes", () => {
  it("subtracts the inactivity window from an automatic finish", () => {
    expect(workoutDurationMinutes("2026-08-08T10:00:00.000Z", "2026-08-08T10:55:00.000Z", 15)).toBe(40);
  });

  it("keeps a positive duration for short workouts", () => {
    expect(workoutDurationMinutes("2026-08-08T10:00:00.000Z", "2026-08-08T10:15:00.000Z", 15)).toBe(1);
  });
});
