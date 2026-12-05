import type { CardioLog, WorkoutLog } from "../../core/models/types";

export type HistoryEntry =
  | { kind: "strength"; id: string; performedAt: string; log: WorkoutLog }
  | { kind: "cardio"; id: string; performedAt: string; log: CardioLog };

export function mergeHistoryEntries(workoutLogs: WorkoutLog[], cardioLogs: CardioLog[]): HistoryEntry[] {
  return [
    ...workoutLogs.map((log) => ({ kind: "strength" as const, id: log.id, performedAt: log.performedAt, log })),
    ...cardioLogs.map((log) => ({ kind: "cardio" as const, id: log.id, performedAt: log.performedAt, log }))
  ].sort((left, right) => new Date(right.performedAt).getTime() - new Date(left.performedAt).getTime());
}
