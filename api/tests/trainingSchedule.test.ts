import { describe, expect, it } from "vitest";
import { parseDateKey, weekdayForDate, weekDateKeys } from "../src/modules/trainingSchedule/date.js";
import { scheduleStatus } from "../src/modules/trainingSchedule/routes.js";

describe("training schedule dates", () => {
  it("builds a Monday-to-Sunday week without timezone drift", () => {
    const monday = parseDateKey("2026-08-10")!;
    expect(weekdayForDate(monday)).toBe("monday");
    expect(weekDateKeys(monday)).toEqual([
      { date: "2026-08-10", weekday: "monday" },
      { date: "2026-08-11", weekday: "tuesday" },
      { date: "2026-08-12", weekday: "wednesday" },
      { date: "2026-08-13", weekday: "thursday" },
      { date: "2026-08-14", weekday: "friday" },
      { date: "2026-08-15", weekday: "saturday" },
      { date: "2026-08-16", weekday: "sunday" }
    ]);
    expect(parseDateKey("2026-02-30")).toBeNull();
  });

  it("applies status priority consistently", () => {
    expect(scheduleStatus({ hasDay: false, active: false, completed: false, skipped: false })).toBe("rest");
    expect(scheduleStatus({ hasDay: true, active: false, completed: false, skipped: false })).toBe("planned");
    expect(scheduleStatus({ hasDay: true, active: false, completed: false, skipped: true })).toBe("skipped");
    expect(scheduleStatus({ hasDay: true, active: false, completed: true, skipped: true })).toBe("completed");
    expect(scheduleStatus({ hasDay: true, active: true, completed: true, skipped: true })).toBe("active");
  });
});
