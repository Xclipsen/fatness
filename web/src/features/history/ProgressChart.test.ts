import { describe, expect, it } from "vitest";
import type { ExerciseProgressPoint } from "../../core/models/types";
import { chartCoordinates } from "./ProgressChart";

const points: ExerciseProgressPoint[] = [
  { workoutLogId: "one", performedAt: "2026-08-01T10:00:00.000Z", maxWeightKg: 60, volumeKg: 1200, estimatedOneRepMaxKg: 80 },
  { workoutLogId: "two", performedAt: "2026-08-08T10:00:00.000Z", maxWeightKg: 70, volumeKg: 1500, estimatedOneRepMaxKg: 90 }
];

describe("chartCoordinates", () => {
  it("scales values from left to right and low to high", () => {
    const coordinates = chartCoordinates(points, "maxWeightKg");
    expect(coordinates[0].x).toBeLessThan(coordinates[1].x);
    expect(coordinates[0].y).toBeGreaterThan(coordinates[1].y);
  });

  it("ignores missing metric points", () => {
    const missing = [{ ...points[0], estimatedOneRepMaxKg: null }];
    expect(chartCoordinates(missing, "estimatedOneRepMaxKg")).toEqual([]);
  });
});
