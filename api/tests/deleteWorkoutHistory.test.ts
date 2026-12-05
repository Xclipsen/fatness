import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  activeWorkout: { findUnique: vi.fn() },
  exerciseSetPreset: { deleteMany: vi.fn() },
  trainingDaySkip: { deleteMany: vi.fn() },
  cardioLog: { deleteMany: vi.fn() },
  workoutLog: { deleteMany: vi.fn() }
}));

vi.mock("../src/db/prisma.js", () => ({
  prisma: { $transaction: mocks.transaction }
}));

import { deleteWorkoutHistory } from "../src/modules/workoutLogs/routes.js";

describe("deleteWorkoutHistory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (tx: typeof mocks) => unknown) => callback(mocks));
    mocks.activeWorkout.findUnique.mockResolvedValue(null);
    mocks.exerciseSetPreset.deleteMany.mockResolvedValue({ count: 0 });
    mocks.trainingDaySkip.deleteMany.mockResolvedValue({ count: 0 });
    mocks.cardioLog.deleteMany.mockResolvedValue({ count: 0 });
    mocks.workoutLog.deleteMany.mockResolvedValue({ count: 0 });
  });

  it("deletes strength and cardio history in the same transaction", async () => {
    await expect(deleteWorkoutHistory("user-1")).resolves.toBe(true);
    expect(mocks.cardioLog.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-1" } });
    expect(mocks.workoutLog.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-1" } });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });

  it("deletes nothing while a workout is active", async () => {
    mocks.activeWorkout.findUnique.mockResolvedValue({ id: "active-1" });

    await expect(deleteWorkoutHistory("user-1")).resolves.toBe(false);
    expect(mocks.exerciseSetPreset.deleteMany).not.toHaveBeenCalled();
    expect(mocks.trainingDaySkip.deleteMany).not.toHaveBeenCalled();
    expect(mocks.cardioLog.deleteMany).not.toHaveBeenCalled();
    expect(mocks.workoutLog.deleteMany).not.toHaveBeenCalled();
  });

  it("propagates a deletion failure from the transaction without continuing", async () => {
    const databaseError = new Error("database unavailable");
    mocks.cardioLog.deleteMany.mockRejectedValue(databaseError);

    await expect(deleteWorkoutHistory("user-1")).rejects.toBe(databaseError);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.workoutLog.deleteMany).not.toHaveBeenCalled();
  });
});
