import { describe, expect, it } from "vitest";
import type { OccupancyObservation } from "../../core/models/types";
import { hourlyOccupancy, millisecondsUntilNextOccupancyRefresh } from "./TodayPage";

function observation(id: string, observedAt: string, visitorCount: number): OccupancyObservation {
  return { id, observedAt, visitorCount, collectedAt: observedAt };
}

describe("hourlyOccupancy", () => {
  it("groups today's measurements into studio-local hourly averages", () => {
    const observations = [
      observation("one", "2026-08-08T08:05:00.000Z", 10),
      observation("two", "2026-08-08T08:55:00.000Z", 20),
      observation("three", "2026-08-08T09:05:00.000Z", 30),
      observation("old", "2026-08-07T08:05:00.000Z", 99)
    ];

    expect(hourlyOccupancy(observations, "Europe/Berlin", new Date("2026-08-08T12:00:00.000Z"))).toEqual([
      { minuteOfDay: 600, sampleCount: 2, averageVisitors: 15, minimumVisitors: 10, maximumVisitors: 20 },
      { minuteOfDay: 660, sampleCount: 1, averageVisitors: 30, minimumVisitors: 30, maximumVisitors: 30 }
    ]);
  });

  it("uses the supplied gym timezone around midnight", () => {
    const observations = [observation("midnight", "2026-08-07T22:15:00.000Z", 12)];

    expect(hourlyOccupancy(observations, "Europe/Berlin", new Date("2026-08-08T10:00:00.000Z"))).toEqual([
      { minuteOfDay: 0, sampleCount: 1, averageVisitors: 12, minimumVisitors: 12, maximumVisitors: 12 }
    ]);
  });

  it("refreshes shortly after the next quarter-hour measurement", () => {
    expect(millisecondsUntilNextOccupancyRefresh(new Date("2026-08-15T10:08:00.000Z"))).toBe(7 * 60_000 + 30_000);
    expect(millisecondsUntilNextOccupancyRefresh(new Date("2026-08-15T10:15:30.000Z"))).toBe(15 * 60_000);
  });
});
