import { describe, expect, it } from "vitest";
import type { CardioLog } from "../../core/models/types";
import {
  cardioActivityLabel,
  cardioInputFromDraft,
  cardioMetrics,
  cardioZoneLabel,
  CardioFormValidationError,
  draftFromCardioLog,
  emptyCardioDraft
} from "./cardio";

const cardioLog: CardioLog = {
  id: "cardio-1",
  userId: "user-1",
  activityType: "ROWING",
  performedAt: "2026-08-10T12:00:00.000Z",
  durationMinutes: 30,
  distanceKm: null,
  caloriesKcal: null,
  averageHeartRateBpm: null,
  intensityZone: null,
  notes: null,
  createdAt: "2026-08-10T12:30:00.000Z",
  updatedAt: "2026-08-10T12:30:00.000Z"
};

describe("cardio form mapping", () => {
  it("maps entered values to the API input", () => {
    const input = cardioInputFromDraft({
      ...emptyCardioDraft(new Date("2026-08-10T12:00:00.000Z")),
      activityType: "CYCLING",
      performedAt: "2026-08-10T12:00",
      durationMinutes: "45",
      distanceKm: "18.5",
      caloriesKcal: "420",
      averageHeartRateBpm: "138",
      intensityZone: "3",
      notes: "  Gute Einheit  "
    });

    expect(input).toMatchObject({
      activityType: "CYCLING",
      durationMinutes: 45,
      distanceKm: 18.5,
      caloriesKcal: 420,
      averageHeartRateBpm: 138,
      intensityZone: 3,
      notes: "Gute Einheit"
    });
    expect(new Date(input.performedAt).getTime()).toBe(new Date("2026-08-10T12:00").getTime());
  });

  it("maps empty optional values to null", () => {
    const input = cardioInputFromDraft({
      ...emptyCardioDraft(),
      performedAt: "2026-08-10T12:00",
      durationMinutes: "20"
    });

    expect(input).toMatchObject({
      distanceKm: null,
      caloriesKcal: null,
      averageHeartRateBpm: null,
      intensityZone: null,
      notes: null
    });
  });

  it("preserves the original instant when an ambiguous winter-time value is unchanged", () => {
    const runtime = globalThis as typeof globalThis & { process: { env: Record<string, string | undefined> } };
    const previousTimezone = runtime.process.env.TZ;
    runtime.process.env.TZ = "Europe/Berlin";
    try {
      const original = { ...cardioLog, performedAt: "2025-10-26T01:30:42.000Z" };
      const draft = draftFromCardioLog(original);

      expect(draft.performedAt).toBe("2025-10-26T02:30");
      expect(cardioInputFromDraft(draft).performedAt).toBe(original.performedAt);
    } finally {
      if (previousTimezone === undefined) delete runtime.process.env.TZ;
      else runtime.process.env.TZ = previousTimezone;
    }
  });

  it("rejects a local time that does not exist during the daylight-saving change", () => {
    const runtime = globalThis as typeof globalThis & { process: { env: Record<string, string | undefined> } };
    const previousTimezone = runtime.process.env.TZ;
    runtime.process.env.TZ = "Europe/Berlin";
    try {
      expect(() => cardioInputFromDraft({
        ...emptyCardioDraft(),
        performedAt: "2025-03-30T02:30",
        durationMinutes: "30"
      })).toThrow("Diese lokale Startzeit existiert nicht.");
    } finally {
      if (previousTimezone === undefined) delete runtime.process.env.TZ;
      else runtime.process.env.TZ = previousTimezone;
    }
  });

  it("reports the affected field for validation errors", () => {
    try {
      cardioInputFromDraft({
        ...emptyCardioDraft(),
        performedAt: "2025-01-01T12:00",
        durationMinutes: "0"
      });
      throw new Error("Expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(CardioFormValidationError);
      expect((error as CardioFormValidationError).field).toBe("durationMinutes");
    }
  });

  it("enforces database-safe numeric limits", () => {
    const draft = {
      ...emptyCardioDraft(),
      performedAt: "2025-01-01T12:00",
      durationMinutes: "30"
    };

    expect(() => cardioInputFromDraft({ ...draft, distanceKm: "0.001" })).toThrow("höchstens zwei Nachkommastellen");
    expect(() => cardioInputFromDraft({ ...draft, distanceKm: "1000000" })).toThrow("höchstens 999.999,99 km");
    expect(() => cardioInputFromDraft({ ...draft, durationMinutes: "2147483648" })).toThrow("Die Dauer ist zu groß");
    expect(() => cardioInputFromDraft({ ...draft, caloriesKcal: "2147483648" })).toThrow("Die Kalorienzahl ist zu groß");
    expect(cardioInputFromDraft({
      ...draft,
      durationMinutes: "2147483647",
      distanceKm: "999999.99",
      caloriesKcal: "2147483647"
    })).toMatchObject({
      durationMinutes: 2_147_483_647,
      distanceKm: 999_999.99,
      caloriesKcal: 2_147_483_647
    });
  });
});

describe("cardio labels and visible metrics", () => {
  it("uses the expected German activity and zone labels", () => {
    expect(cardioActivityLabel("TREADMILL")).toBe("Laufband");
    expect(cardioActivityLabel("ROWING")).toBe("Rudern");
    expect(cardioActivityLabel("STEPPER")).toBe("Stepper");
    expect(cardioActivityLabel("CYCLING")).toBe("Fahrrad");
    expect(cardioZoneLabel(1)).toBe("Zone 1 – sehr leicht");
    expect(cardioZoneLabel(5)).toBe("Zone 5 – maximal");
  });

  it("only exposes metrics that were actually recorded", () => {
    expect(cardioMetrics(cardioLog).map((metric) => metric.key)).toEqual(["duration"]);
    expect(cardioMetrics({ ...cardioLog, distanceKm: 5.5, averageHeartRateBpm: 145 }).map((metric) => metric.key))
      .toEqual(["duration", "distance", "heart-rate"]);
  });
});
