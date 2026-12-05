import { describe, expect, it } from "vitest";
import { millisecondsUntilNextOccupancyCollection, occupancyCollectionSlot } from "../src/jobs/occupancySchedule.js";

describe("occupancy collection schedule", () => {
  it("waits for the next quarter-hour boundary", () => {
    expect(millisecondsUntilNextOccupancyCollection(new Date("2026-08-15T10:08:00.000Z"), 900)).toBe(7 * 60_000);
    expect(millisecondsUntilNextOccupancyCollection(new Date("2026-08-15T10:15:00.000Z"), 900)).toBe(15 * 60_000);
  });

  it("deduplicates observations within the same quarter-hour", () => {
    expect(occupancyCollectionSlot(new Date("2026-08-15T10:29:59.999Z"), 900).toISOString()).toBe("2026-08-15T10:15:00.000Z");
  });
});
