import { describe, expect, it } from "vitest";
import { aggregateHistoricalOccupancy } from "../src/modules/occupancy/aggregation.js";

describe("aggregateHistoricalOccupancy", () => {
  it("groups observations by local weekday and time bucket", () => {
    const result = aggregateHistoricalOccupancy(
      [
        { observedAt: new Date("2026-07-06T16:05:00Z"), visitorCount: 40 },
        { observedAt: new Date("2026-07-13T16:25:00Z"), visitorCount: 60 }
      ],
      "Europe/Berlin",
      30
    );

    expect(result).toEqual([
      {
        dayOfWeek: 1,
        minuteOfDay: 18 * 60,
        sampleCount: 2,
        averageVisitors: 50,
        minimumVisitors: 40,
        maximumVisitors: 60
      }
    ]);
  });

  it("uses the configured timezone across daylight-saving changes", () => {
    const result = aggregateHistoricalOccupancy(
      [
        { observedAt: new Date("2026-01-05T17:10:00Z"), visitorCount: 30 },
        { observedAt: new Date("2026-07-06T16:10:00Z"), visitorCount: 50 }
      ],
      "Europe/Berlin",
      30
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ dayOfWeek: 1, minuteOfDay: 18 * 60, averageVisitors: 40 });
  });

  it("weights each local day equally when sampling frequencies differ", () => {
    const result = aggregateHistoricalOccupancy(
      [
        { observedAt: new Date("2026-07-06T08:05:00Z"), visitorCount: 0 },
        { observedAt: new Date("2026-07-06T08:25:00Z"), visitorCount: 100 },
        { observedAt: new Date("2026-07-13T08:10:00Z"), visitorCount: 100 }
      ],
      "Europe/Berlin",
      60
    );

    expect(result).toEqual([
      {
        dayOfWeek: 1,
        minuteOfDay: 10 * 60,
        sampleCount: 3,
        averageVisitors: 75,
        minimumVisitors: 0,
        maximumVisitors: 100
      }
    ]);
  });
});
