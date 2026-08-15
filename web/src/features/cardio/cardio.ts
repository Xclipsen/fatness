import type { CardioActivityType, CardioIntensityZone, CardioLog, CardioLogInput } from "../../core/models/types";

export const cardioActivities: Array<{ value: CardioActivityType; label: string }> = [
  { value: "TREADMILL", label: "Laufband" },
  { value: "ROWING", label: "Rudern" },
  { value: "STEPPER", label: "Stepper" },
  { value: "CYCLING", label: "Fahrrad" }
];

export const cardioZones: Array<{ value: CardioIntensityZone; label: string }> = [
  { value: 1, label: "Zone 1 – sehr leicht" },
  { value: 2, label: "Zone 2 – leicht" },
  { value: 3, label: "Zone 3 – moderat" },
  { value: 4, label: "Zone 4 – hart" },
  { value: 5, label: "Zone 5 – maximal" }
];

export type CardioFormDraft = {
  activityType: CardioActivityType;
  performedAt: string;
  originalPerformedAt?: string;
  durationMinutes: string;
  distanceKm: string;
  caloriesKcal: string;
  averageHeartRateBpm: string;
  intensityZone: "" | `${CardioIntensityZone}`;
  notes: string;
};

export type CardioFormField = Exclude<keyof CardioFormDraft, "originalPerformedAt">;

export class CardioFormValidationError extends Error {
  constructor(public field: CardioFormField, message: string) {
    super(message);
    this.name = "CardioFormValidationError";
  }
}

const maxDatabaseInteger = 2_147_483_647;
const maxDistanceKm = 999_999.99;

export function localDateTimeValue(value: string | Date) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function emptyCardioDraft(date = new Date()): CardioFormDraft {
  return {
    activityType: "TREADMILL",
    performedAt: localDateTimeValue(date),
    durationMinutes: "",
    distanceKm: "",
    caloriesKcal: "",
    averageHeartRateBpm: "",
    intensityZone: "",
    notes: ""
  };
}

export function draftFromCardioLog(cardioLog: CardioLog): CardioFormDraft {
  return {
    activityType: cardioLog.activityType,
    performedAt: localDateTimeValue(cardioLog.performedAt),
    originalPerformedAt: cardioLog.performedAt,
    durationMinutes: String(cardioLog.durationMinutes),
    distanceKm: cardioLog.distanceKm == null ? "" : String(cardioLog.distanceKm),
    caloriesKcal: cardioLog.caloriesKcal == null ? "" : String(cardioLog.caloriesKcal),
    averageHeartRateBpm: cardioLog.averageHeartRateBpm == null ? "" : String(cardioLog.averageHeartRateBpm),
    intensityZone: cardioLog.intensityZone == null ? "" : String(cardioLog.intensityZone) as `${CardioIntensityZone}`,
    notes: cardioLog.notes ?? ""
  };
}

function requiredInteger(value: string, field: CardioFormField, label: string) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new CardioFormValidationError(field, `${label} muss eine positive ganze Zahl sein.`);
  if (parsed > maxDatabaseInteger) throw new CardioFormValidationError(field, `${label} ist zu groß.`);
  return parsed;
}

function optionalNumber(value: string, field: CardioFormField, label: string) {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) throw new CardioFormValidationError(field, `${label} muss größer als 0 sein.`);
  return parsed;
}

function optionalInteger(value: string, field: CardioFormField, label: string) {
  const parsed = optionalNumber(value, field, label);
  if (parsed !== null && !Number.isInteger(parsed)) throw new CardioFormValidationError(field, `${label} muss eine ganze Zahl sein.`);
  if (parsed !== null && parsed > maxDatabaseInteger) throw new CardioFormValidationError(field, `${label} ist zu groß.`);
  return parsed;
}

function parseLocalDateTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new CardioFormValidationError("performedAt", "Bitte Datum und Startzeit angeben.");

  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  if (
    Number.isNaN(date.getTime())
    || date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
    || date.getHours() !== hour
    || date.getMinutes() !== minute
  ) {
    throw new CardioFormValidationError("performedAt", "Diese lokale Startzeit existiert nicht.");
  }
  return date;
}

export function cardioInputFromDraft(draft: CardioFormDraft): CardioLogInput {
  const originalPerformedAt = draft.originalPerformedAt ? new Date(draft.originalPerformedAt) : null;
  const performedAt = originalPerformedAt
    && !Number.isNaN(originalPerformedAt.getTime())
    && localDateTimeValue(originalPerformedAt) === draft.performedAt
    ? originalPerformedAt
    : parseLocalDateTime(draft.performedAt);
  if (performedAt.getTime() > Date.now() + 5 * 60_000) {
    throw new CardioFormValidationError("performedAt", "Cardioeinträge dürfen nicht in der Zukunft liegen.");
  }

  const averageHeartRateBpm = optionalInteger(draft.averageHeartRateBpm, "averageHeartRateBpm", "Der Durchschnittspuls");
  if (averageHeartRateBpm !== null && (averageHeartRateBpm < 30 || averageHeartRateBpm > 250)) {
    throw new CardioFormValidationError("averageHeartRateBpm", "Der Durchschnittspuls muss zwischen 30 und 250 liegen.");
  }

  const distanceKm = optionalNumber(draft.distanceKm, "distanceKm", "Die Distanz");
  if (distanceKm !== null && distanceKm > maxDistanceKm) {
    throw new CardioFormValidationError("distanceKm", "Die Distanz darf höchstens 999.999,99 km betragen.");
  }
  if (distanceKm !== null && Number(distanceKm.toFixed(2)) !== distanceKm) {
    throw new CardioFormValidationError("distanceKm", "Die Distanz darf höchstens zwei Nachkommastellen haben.");
  }

  return {
    activityType: draft.activityType,
    performedAt: performedAt.toISOString(),
    durationMinutes: requiredInteger(draft.durationMinutes, "durationMinutes", "Die Dauer"),
    distanceKm,
    caloriesKcal: optionalInteger(draft.caloriesKcal, "caloriesKcal", "Die Kalorienzahl"),
    averageHeartRateBpm,
    intensityZone: draft.intensityZone ? Number(draft.intensityZone) as CardioIntensityZone : null,
    notes: draft.notes.trim() || null
  };
}

export function cardioActivityLabel(activityType: CardioActivityType) {
  return cardioActivities.find((activity) => activity.value === activityType)?.label ?? activityType;
}

export function cardioZoneLabel(zone: CardioIntensityZone) {
  return cardioZones.find((entry) => entry.value === zone)?.label ?? `Zone ${zone}`;
}

export function cardioMetrics(cardioLog: CardioLog) {
  const metrics = [{ key: "duration", label: "Dauer", value: `${cardioLog.durationMinutes} Min.` }];
  if (cardioLog.distanceKm !== null) metrics.push({ key: "distance", label: "Distanz", value: `${cardioLog.distanceKm.toLocaleString("de-DE", { maximumFractionDigits: 2 })} km` });
  if (cardioLog.caloriesKcal !== null) metrics.push({ key: "calories", label: "Kalorien", value: `${cardioLog.caloriesKcal} kcal` });
  if (cardioLog.averageHeartRateBpm !== null) metrics.push({ key: "heart-rate", label: "Ø Puls", value: `${cardioLog.averageHeartRateBpm} bpm` });
  return metrics;
}
