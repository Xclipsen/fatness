import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardioLog, TrainingDay, TrainingPlan, WorkoutLog, WorkoutLogInput } from "../models/types";
import { readCache, removeCache, writeCache } from "../cache/cache";
import {
  createCardioLog,
  createWorkoutLog,
  deleteCardioLog,
  deleteWorkoutHistory,
  deleteWorkoutLog,
  fetchCardioLogs,
  fetchTrainingPlan,
  fetchWorkoutLogs,
  updateCardioLog,
  updateWorkoutLog
} from "./client";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  clear() {
    this.values.clear();
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

const baseLog: CardioLog = {
  id: "cardio-1",
  userId: "user-1",
  activityType: "ROWING",
  performedAt: "2025-01-02T12:00:00.000Z",
  durationMinutes: 30,
  distanceKm: null,
  caloriesKcal: null,
  averageHeartRateBpm: null,
  intensityZone: null,
  notes: null,
  createdAt: "2025-01-02T12:30:00.000Z",
  updatedAt: "2025-01-02T12:30:00.000Z"
};

const baseWorkoutLog: WorkoutLog = {
  id: "workout-1",
  performedAt: "2025-01-02T10:00:00.000Z",
  durationMinutes: 60,
  notes: null,
  exerciseLogs: []
};

const workoutInput: WorkoutLogInput = {
  activeWorkoutId: "active-1",
  workoutDayId: "day-1",
  performedAt: baseWorkoutLog.performedAt,
  durationMinutes: 60,
  notes: null,
  exerciseLogs: []
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status: 200
  });
}

describe("cardio API cache synchronization", () => {
  let storage: MemoryStorage;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    storage = new MemoryStorage();
    storage.setItem("fatness.user", JSON.stringify({ id: "user-1", email: "test@example.com" }));
    vi.stubGlobal("localStorage", storage);
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("inserts a created backdated entry once and keeps the cache chronological", async () => {
    const newer = { ...baseLog, id: "newer", performedAt: "2025-02-01T12:00:00.000Z" };
    const created = { ...baseLog, id: "created", performedAt: "2025-01-01T12:00:00.000Z" };
    writeCache("cardioLogs", [newer, { ...created, durationMinutes: 5 }]);
    fetchMock.mockResolvedValue(jsonResponse({ cardioLog: created }));

    await createCardioLog({
      activityType: created.activityType,
      performedAt: created.performedAt,
      durationMinutes: created.durationMinutes,
      distanceKm: null,
      caloriesKcal: null,
      averageHeartRateBpm: null,
      intensityZone: null,
      notes: null
    });

    expect(readCache<CardioLog[]>("cardioLogs")?.map((log) => log.id)).toEqual(["newer", "created"]);
  });

  it("does not turn a single mutation result into a misleading complete Cardio cache", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ cardioLog: baseLog }));

    await createCardioLog({
      activityType: baseLog.activityType,
      performedAt: baseLog.performedAt,
      durationMinutes: baseLog.durationMinutes,
      distanceKm: null,
      caloriesKcal: null,
      averageHeartRateBpm: null,
      intensityZone: null,
      notes: null
    });

    expect(readCache<CardioLog[]>("cardioLogs")).toBeNull();
  });

  it("replaces and reorders an updated cache entry", async () => {
    const other = { ...baseLog, id: "other", performedAt: "2025-01-15T12:00:00.000Z" };
    const updated = { ...baseLog, performedAt: "2025-01-01T12:00:00.000Z", durationMinutes: 45 };
    writeCache("cardioLogs", [baseLog, other]);
    fetchMock.mockResolvedValue(jsonResponse({ cardioLog: updated }));

    await updateCardioLog(baseLog.id, { durationMinutes: 45 });

    const cached = readCache<CardioLog[]>("cardioLogs");
    expect(cached?.map((log) => log.id)).toEqual(["other", baseLog.id]);
    expect(cached?.find((log) => log.id === baseLog.id)?.durationMinutes).toBe(45);
  });

  it("removes a deleted entry from the offline cache", async () => {
    writeCache("cardioLogs", [baseLog, { ...baseLog, id: "other" }]);
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

    await deleteCardioLog(baseLog.id);

    expect(readCache<CardioLog[]>("cardioLogs")?.map((log) => log.id)).toEqual(["other"]);
  });

  it("does not turn a successful server write into an error when cache access fails", async () => {
    const unavailableStorage = new MemoryStorage();
    unavailableStorage.setItem("fatness.user", JSON.stringify({ id: "user-1", email: "test@example.com" }));
    const getItem = unavailableStorage.getItem.bind(unavailableStorage);
    unavailableStorage.getItem = (key: string) => {
      if (key.startsWith("fatness.cache.")) throw new Error("Storage unavailable");
      return getItem(key);
    };
    vi.stubGlobal("localStorage", unavailableStorage);
    fetchMock.mockResolvedValue(jsonResponse({ cardioLog: baseLog }));

    await expect(createCardioLog({
      activityType: baseLog.activityType,
      performedAt: baseLog.performedAt,
      durationMinutes: baseLog.durationMinutes,
      distanceKm: null,
      caloriesKcal: null,
      averageHeartRateBpm: null,
      intensityZone: null,
      notes: null
    })).resolves.toEqual({ cardioLog: baseLog });
  });

  it("returns server data and successful bulk deletes when cache writes fail", async () => {
    const unavailableStorage = new MemoryStorage();
    unavailableStorage.setItem("fatness.user", JSON.stringify({ id: "user-1", email: "test@example.com" }));
    const setItem = unavailableStorage.setItem.bind(unavailableStorage);
    unavailableStorage.setItem = (key: string, value: string) => {
      if (key.startsWith("fatness.cache.")) throw new Error("Storage unavailable");
      setItem(key, value);
    };
    vi.stubGlobal("localStorage", unavailableStorage);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ cardioLogs: [baseLog] }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    await expect(fetchCardioLogs()).resolves.toEqual([baseLog]);
    await expect(deleteWorkoutHistory()).resolves.toEqual({ ok: true });
  });

  it("keeps a complete strength cache in sync after create, update and delete", async () => {
    const newer = { ...baseWorkoutLog, id: "newer", performedAt: "2025-02-01T10:00:00.000Z" };
    const updated = { ...baseWorkoutLog, performedAt: "2025-01-01T10:00:00.000Z", durationMinutes: 75 };
    writeCache("workoutLogs", [newer]);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ workoutLog: baseWorkoutLog }))
      .mockResolvedValueOnce(jsonResponse({ workoutLog: updated }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    await createWorkoutLog(workoutInput);
    expect(readCache<WorkoutLog[]>("workoutLogs")?.map((log) => log.id)).toEqual(["newer", baseWorkoutLog.id]);

    await updateWorkoutLog(baseWorkoutLog.id, {
      performedAt: updated.performedAt,
      durationMinutes: updated.durationMinutes,
      notes: null,
      exerciseLogs: []
    });
    expect(readCache<WorkoutLog[]>("workoutLogs")?.find((log) => log.id === baseWorkoutLog.id)?.durationMinutes).toBe(75);

    await deleteWorkoutLog(baseWorkoutLog.id);
    expect(readCache<WorkoutLog[]>("workoutLogs")?.map((log) => log.id)).toEqual(["newer"]);
  });

  it("returns strength server data when cache writes fail", async () => {
    const unavailableStorage = new MemoryStorage();
    unavailableStorage.setItem("fatness.user", JSON.stringify({ id: "user-1", email: "test@example.com" }));
    const setItem = unavailableStorage.setItem.bind(unavailableStorage);
    unavailableStorage.setItem = (key: string, value: string) => {
      if (key.startsWith("fatness.cache.")) throw new Error("Storage unavailable");
      setItem(key, value);
    };
    vi.stubGlobal("localStorage", unavailableStorage);
    fetchMock.mockResolvedValue(jsonResponse({ workoutLogs: [baseWorkoutLog] }));

    await expect(fetchWorkoutLogs()).resolves.toEqual([baseWorkoutLog]);
  });

  it("returns a server training plan when cache writes fail", async () => {
    const unavailableStorage = new MemoryStorage();
    unavailableStorage.setItem("fatness.user", JSON.stringify({ id: "user-1", email: "test@example.com" }));
    const setItem = unavailableStorage.setItem.bind(unavailableStorage);
    unavailableStorage.setItem = (key: string, value: string) => {
      if (key.startsWith("fatness.cache.")) throw new Error("Storage unavailable");
      setItem(key, value);
    };
    vi.stubGlobal("localStorage", unavailableStorage);
    const plan: TrainingPlan = {
      id: "plan-1",
      name: "Mein Plan",
      description: null,
      isTemplate: false,
      ownerUserId: "user-1",
      deletedAt: null,
      days: []
    };
    fetchMock.mockResolvedValue(jsonResponse({ plan, days: plan.days }));

    await expect(fetchTrainingPlan()).resolves.toEqual([]);
  });

  it("cleans personal and partial plan caches after history deletion while preserving templates", async () => {
    const days: TrainingDay[] = [{
      id: "day-1",
      trainingPlanId: "plan-1",
      weekday: "monday",
      title: "Push",
      focus: "Brust",
      sortOrder: 1,
      exercises: [{
        id: "exercise-1",
        name: "Bankdrücken",
        warmup: { sets: 1, reps: 10, intensity: "leicht" },
        workingSets: 3,
        repRange: { min: 8, max: 12 },
        category: "heavy",
        sortOrder: 1,
        setPresets: [{ id: "preset-1", setType: "working", setNumber: 1, weightKg: 80, reps: 10, rir: 2 }]
      }]
    }];
    const plan: TrainingPlan = {
      id: "plan-1",
      name: "Mein Plan",
      description: null,
      isTemplate: false,
      ownerUserId: "user-1",
      deletedAt: null,
      days
    };
    writeCache("trainingPlan", days);
    writeCache("activeTrainingPlan", plan);
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ ok: true })));

    await deleteWorkoutHistory();

    expect(readCache<TrainingDay[]>("trainingPlan")?.[0].exercises[0].setPresets).toEqual([]);
    expect(readCache<TrainingPlan>("activeTrainingPlan")?.days[0].exercises[0].setPresets).toEqual([]);

    const template = { ...plan, id: "template-1", isTemplate: true, ownerUserId: null };
    writeCache("trainingPlan", days);
    writeCache("activeTrainingPlan", template);

    await deleteWorkoutHistory();

    expect(readCache<TrainingDay[]>("trainingPlan")?.[0].exercises[0].setPresets).toHaveLength(1);
    expect(readCache<TrainingPlan>("activeTrainingPlan")?.days[0].exercises[0].setPresets).toHaveLength(1);

    writeCache("trainingPlan", days);
    removeCache("activeTrainingPlan");

    await deleteWorkoutHistory();

    expect(readCache<TrainingDay[]>("trainingPlan")).toBeNull();
  });
});
