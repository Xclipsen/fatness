import { describe, expect, it } from "vitest";
import type { CardioLog, WorkoutLog } from "../../core/models/types";
import { buildWorkoutHeatmap } from "./HistoryPage";
import { mergeHistoryEntries } from "./historyEntries";

const strengthLog = {
  id: "strength-1",
  performedAt: "2026-08-08T12:00:00.000Z",
  durationMinutes: 50,
  notes: null,
  exerciseLogs: []
} as WorkoutLog;

const cardioLog = {
  id: "cardio-1",
  userId: "user-1",
  activityType: "TREADMILL",
  performedAt: "2026-08-09T12:00:00.000Z",
  durationMinutes: 30,
  distanceKm: 5,
  caloriesKcal: null,
  averageHeartRateBpm: null,
  intensityZone: 2,
  notes: null,
  createdAt: "2026-08-09T12:30:00.000Z",
  updatedAt: "2026-08-09T12:30:00.000Z"
} as CardioLog;

describe("mixed history entries", () => {
  it("sorts strength and cardio together by performed date", () => {
    expect(mergeHistoryEntries([strengthLog], [cardioLog]).map((entry) => entry.kind))
      .toEqual(["cardio", "strength"]);
  });

  it("keeps cardio out of the strength heatmap", () => {
    expect(mergeHistoryEntries([strengthLog], [cardioLog])).toHaveLength(2);
    const heatmap = buildWorkoutHeatmap([strengthLog], new Date(2026, 7, 10, 12));
    expect(heatmap.workoutCount).toBe(1);
    expect(heatmap.totalDurationMinutes).toBe(50);
  });
});
