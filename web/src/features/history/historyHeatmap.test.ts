import { describe, expect, it } from "vitest";
import type { WorkoutLog } from "../../core/models/types";
import { buildWorkoutHeatmap } from "./HistoryPage";

function workout(performedAt: string, durationMinutes: number | null, id = performedAt): WorkoutLog {
  return {
    id,
    performedAt,
    durationMinutes,
    notes: null,
    exerciseLogs: []
  };
}

function heatmapDay(logs: WorkoutLog[], dateKey: string) {
  const heatmap = buildWorkoutHeatmap(logs, new Date(2026, 7, 8, 12));
  return heatmap.weeks.flat().find((day) => day.dateKey === dateKey);
}

describe("buildWorkoutHeatmap", () => {
  it("assigns stronger greens to longer workout days", () => {
    const logs = [
      workout("2026-08-01T12:00:00", 30),
      workout("2026-08-02T12:00:00", 60),
      workout("2026-08-03T12:00:00", 90),
      workout("2026-08-04T12:00:00", 120)
    ];

    expect(heatmapDay(logs, "2026-08-01")?.level).toBe(1);
    expect(heatmapDay(logs, "2026-08-02")?.level).toBe(2);
    expect(heatmapDay(logs, "2026-08-03")?.level).toBe(3);
    expect(heatmapDay(logs, "2026-08-04")?.level).toBe(4);
  });

  it("combines multiple workouts on the same local day", () => {
    const logs = [
      workout("2026-08-05T08:00:00", 25, "morning"),
      workout("2026-08-05T18:00:00", 35, "evening")
    ];
    const heatmap = buildWorkoutHeatmap(logs, new Date(2026, 7, 8, 12));
    const day = heatmap.weeks.flat().find((candidate) => candidate.dateKey === "2026-08-05");

    expect(day).toMatchObject({ workoutCount: 2, durationMinutes: 60, level: 4 });
    expect(heatmap).toMatchObject({ workoutCount: 2, totalDurationMinutes: 60 });
  });

  it("keeps a workout with no recorded duration unscored", () => {
    const day = heatmapDay([workout("2026-08-06T12:00:00", null)], "2026-08-06");

    expect(day).toMatchObject({ workoutCount: 1, durationMinutes: null, level: 0 });
  });
});
