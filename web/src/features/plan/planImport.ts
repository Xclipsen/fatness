import type { TrainingPlanImport } from "../../core/models/types";

export const trainingPlanImportPrompt = `Konvertiere den Trainingsplan aus unserem bisherigen Gespräch in das folgende JSON-Format für Fatness.

Gib ausschließlich ein gültiges JSON-Objekt zurück, ohne Erklärung, Kommentare oder Markdown-Codeblock.

{
  "version": 1,
  "name": "Name des Plans",
  "description": "Kurze Beschreibung",
  "days": [
    {
      "weekday": "monday",
      "title": "Name des Trainingstags",
      "focus": "Trainierte Muskelgruppen",
      "exercises": [
        {
          "name": "Name der Übung",
          "warmupSets": 1,
          "warmupReps": 10,
          "warmupIntensity": "leicht",
          "workingSets": 3,
          "repMin": 8,
          "repMax": 12,
          "category": "medium"
        }
      ]
    }
  ]
}

Regeln:
- Verwende deutsche Namen für Trainingstage und Übungen.
- weekday ist optional und muss "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday" oder null sein. Jeder Wochentag darf höchstens einmal vorkommen.
- category muss "heavy" für schwere Grundübungen, "medium" für normale Übungen oder "isolation" für Isolationsübungen sein.
- warmupSets muss zwischen 0 und 5 liegen.
- warmupReps muss zwischen 1 und 50 liegen.
- workingSets muss zwischen 1 und 10 liegen.
- repMin und repMax müssen zwischen 1 und 100 liegen; repMin darf nicht größer als repMax sein.
- Füge keine IDs, Gewichte, Sortiernummern oder zusätzlichen Eigenschaften hinzu.`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value);
}

function isCategory(value: unknown): boolean {
  return value === undefined || value === "heavy" || value === "medium" || value === "isolation";
}

function isWeekday(value: unknown): boolean {
  return value === undefined || value === null || ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].includes(String(value));
}

function hasImportShape(value: unknown): value is TrainingPlanImport {
  if (!isRecord(value) || value.version !== 1 || typeof value.name !== "string" || !Array.isArray(value.days) || value.days.length === 0) return false;

  const validDays = value.days.every((day) => isRecord(day)
    && isWeekday(day.weekday)
    && typeof day.title === "string"
    && typeof day.focus === "string"
    && Array.isArray(day.exercises)
    && day.exercises.every((exercise) => isRecord(exercise)
      && typeof exercise.name === "string"
      && isNumber(exercise.workingSets)
      && isNumber(exercise.repMin)
      && isNumber(exercise.repMax)
      && (exercise.warmupSets === undefined || isNumber(exercise.warmupSets))
      && (exercise.warmupReps === undefined || isNumber(exercise.warmupReps))
      && (exercise.warmupIntensity === undefined || typeof exercise.warmupIntensity === "string")
      && isCategory(exercise.category)));
  if (!validDays) return false;
  const assigned = value.days.flatMap((day) => isRecord(day) && typeof day.weekday === "string" ? [day.weekday] : []);
  return new Set(assigned).size === assigned.length;
}

export function parseTrainingPlanImport(input: string): TrainingPlanImport {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Füge zuerst das JSON von ChatGPT ein.");

  let json = trimmed;
  if (trimmed.startsWith("```")) {
    const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/i);
    if (!fenced) throw new Error("Der JSON-Codeblock ist nicht vollständig.");
    json = fenced[1].trim();
  }

  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("Das eingefügte JSON ist nicht gültig.");
  }

  if (!hasImportShape(value)) {
    throw new Error("Das JSON entspricht nicht dem Fatness-Format.");
  }
  return value;
}
