import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usualOccupancy } from "../src/modules/occupancy/usual.js";

const TOKEN = "a-token-only-for-this-test";
const { findUnique, findMany } = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn() }));

vi.mock("../src/config/env.js", () => ({ env: { GYM_NAME: "Studio", OCCUPANCY_READ_TOKEN: "a-token-only-for-this-test" } }));
vi.mock("../src/db/prisma.js", () => ({
  prisma: { gymLocation: { findUnique }, gymOccupancySample: { findMany } }
}));

const { isReader, occupancyNowRoutes } = await import("../src/modules/occupancy/nowRoutes.js");

const at = (iso: string, visitorCount: number) => ({ observedAt: new Date(iso), visitorCount });
// Mondays, 18:00 in Berlin; the clocks change on 2026-10-25.
const NOW = new Date("2026-11-02T17:00:00Z");
const MONDAYS = [at("2026-10-12T16:00:00Z", 20), at("2026-10-19T16:00:00Z", 30), at("2026-10-26T17:00:00Z", 40)];

describe("usualOccupancy", () => {
  it("compares with the same weekday and local time", () => {
    const others = [
      at("2026-10-27T17:00:00Z", 900), // a Tuesday
      at("2026-10-26T14:00:00Z", 900), // another time
      at("2026-11-02T16:45:00Z", 900) // today
    ];
    expect(usualOccupancy([...MONDAYS, ...others], "Europe/Berlin", NOW)).toEqual({ visitorCount: 30, days: 3 });
  });

  it("counts every day once", () => {
    const again = [at("2026-10-26T17:15:00Z", 40), at("2026-10-26T17:30:00Z", 40)];
    expect(usualOccupancy([...MONDAYS, ...again], "Europe/Berlin", NOW)?.visitorCount).toBe(30);
  });

  it("knows nothing before three days are there", () => {
    expect(usualOccupancy(MONDAYS.slice(1), "Europe/Berlin", NOW)).toBeNull();
  });
});

describe("GET /occupancy/now", () => {
  const ask = async (authorization?: string) => {
    const app = Fastify();
    await app.register(occupancyNowRoutes);
    return app.inject({ url: "/occupancy/now", headers: authorization ? { authorization } : {} });
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    findUnique.mockResolvedValue({ id: "1", name: "Studio", timezone: "Europe/Berlin" });
    findMany.mockResolvedValue([...MONDAYS, at("2026-11-02T16:45:00Z", 12)]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("answers with the current and the usual count", async () => {
    const answer = await ask(`Bearer ${TOKEN}`);
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("no-store");
    expect(answer.json()).toEqual({
      gym: { name: "Studio", timezone: "Europe/Berlin" },
      current: { visitorCount: 12, observedAt: "2026-11-02T16:45:00.000Z" },
      usual: { visitorCount: 30, days: 3 }
    });
  });

  it("has nothing to say before the first sample", async () => {
    findMany.mockResolvedValue([]);
    expect((await ask(`Bearer ${TOKEN}`)).json()).toMatchObject({ current: null, usual: null });
  });

  it("reads nothing without the token", async () => {
    for (const wrong of [undefined, "Bearer ", `Bearer ${TOKEN}x`, TOKEN]) {
      expect((await ask(wrong)).statusCode).toBe(401);
    }
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("is closed to everybody as long as no token is set", () => {
    expect(isReader("Bearer undefined", undefined)).toBe(false);
    expect(isReader("Bearer ", "")).toBe(false);
  });
});
