export type SplitPreference = "AUTO" | "FULL_BODY" | "UPPER_LOWER" | "PPL";
export type ResolvedSplit = Exclude<SplitPreference, "AUTO">;

type ExerciseTemplate = {
  name: string;
  warmupSets: number;
  warmupReps: number;
  warmupIntensity: string;
  workingSets: number;
  repMin: number;
  repMax: number;
  category: "heavy" | "medium" | "isolation";
};

type DayTemplate = {
  title: string;
  focus: string;
  exercises: ExerciseTemplate[];
};

const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

const pushA: DayTemplate = {
  title: "Push A",
  focus: "Brust-Fokus",
  exercises: [
    exercise("Brustpresse", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Schulterpresse", 1, 8, "leicht", 2, 6, 10, "heavy"),
    exercise("Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Trizepsdruecken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation")
  ]
};

const pullA: DayTemplate = {
  title: "Pull A",
  focus: "Rueckendichte",
  exercises: [
    exercise("Ruderzug Maschine", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Latzug Maschine", 1, 8, "leicht", 2, 8, 12, "medium"),
    exercise("Reverse Pec Deck", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Bizepscurl Maschine", 1, 12, "leicht", 3, 8, 12, "isolation")
  ]
};

const legsA: DayTemplate = {
  title: "Beine A",
  focus: "Quadrizeps-Fokus",
  exercises: [
    exercise("Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 3, 5, 8, "heavy"),
    exercise("Beinstrecker Maschine", 1, 12, "leicht", 3, 10, 15, "isolation"),
    exercise("Beinbeuger liegend", 1, 12, "leicht", 2, 8, 12, "isolation"),
    exercise("Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"),
    exercise("Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation")
  ]
};

const pushB: DayTemplate = {
  title: "Push B",
  focus: "Schulter-/Trizeps-Fokus",
  exercises: [
    exercise("Schulterpresse", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Dip Maschine mit Unterstuetzung", 1, 8, "leicht", 3, 8, 12, "medium"),
    exercise("Brustpresse", 1, 10, "leicht", 2, 8, 12, "medium"),
    exercise("Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Trizepsdruecken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation")
  ]
};

const pullB: DayTemplate = {
  title: "Pull B",
  focus: "Lat-/Breiten-Fokus",
  exercises: [
    exercise("Latzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"),
    exercise("Ruderzug Maschine", 1, 8, "leicht", 2, 8, 12, "medium"),
    exercise("Reverse Pec Deck", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("45-Grad Rueckenstrecker", 1, 12, "leicht", 2, 10, 15, "medium"),
    exercise("Bizepscurl Maschine", 1, 12, "leicht", 3, 8, 12, "isolation")
  ]
};

const legsB: DayTemplate = {
  title: "Beine B",
  focus: "Beinbeuger-/Gluteus-Fokus",
  exercises: [
    exercise("Beinbeuger liegend", 1, 12, "leicht", 3, 8, 12, "isolation"),
    exercise("Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 2, 6, 10, "heavy"),
    exercise("Beinstrecker Maschine", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Adduktorenmaschine", 1, 15, "leicht", 2, 12, 20, "isolation"),
    exercise("Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"),
    exercise("Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation")
  ]
};

const fullBodyA: DayTemplate = {
  title: "Ganzkoerper A",
  focus: "Grunduebungen",
  exercises: [
    exercise("Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 3, 5, 8, "heavy"),
    exercise("Brustpresse", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Ruderzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"),
    exercise("Beinbeuger liegend", 1, 12, "leicht", 2, 8, 12, "isolation"),
    exercise("Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation")
  ]
};

const fullBodyB: DayTemplate = {
  title: "Ganzkoerper B",
  focus: "Druecken und Ziehen",
  exercises: [
    exercise("Beinpresse", 1, 10, "leicht", 3, 8, 12, "heavy"),
    exercise("Schulterpresse", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Latzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"),
    exercise("Beinstrecker Maschine", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Bizepscurl Maschine", 1, 12, "leicht", 2, 8, 12, "isolation")
  ]
};

const fullBodyC: DayTemplate = {
  title: "Ganzkoerper C",
  focus: "Volumen und Technik",
  exercises: [
    exercise("Kreuzheben Rumaenisch", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Schraegbank Brustpresse", 1, 10, "leicht", 3, 8, 12, "medium"),
    exercise("Ruderzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"),
    exercise("Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Trizepsdruecken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation")
  ]
};

const upperA: DayTemplate = {
  title: "Upper A",
  focus: "Oberkoerper Kraft",
  exercises: [
    exercise("Brustpresse", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Ruderzug Maschine", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Schulterpresse", 1, 10, "leicht", 2, 6, 10, "heavy"),
    exercise("Latzug Maschine", 1, 10, "leicht", 2, 8, 12, "medium"),
    exercise("Trizepsdruecken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation")
  ]
};

const lowerA: DayTemplate = {
  title: "Lower A",
  focus: "Unterkoerper Kraft",
  exercises: [
    exercise("Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 3, 5, 8, "heavy"),
    exercise("Beinbeuger liegend", 1, 12, "leicht", 3, 8, 12, "isolation"),
    exercise("Beinstrecker Maschine", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"),
    exercise("Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation")
  ]
};

const upperB: DayTemplate = {
  title: "Upper B",
  focus: "Oberkoerper Volumen",
  exercises: [
    exercise("Schulterpresse", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Latzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"),
    exercise("Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Reverse Pec Deck", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Bizepscurl Maschine", 1, 12, "leicht", 2, 8, 12, "isolation")
  ]
};

const lowerB: DayTemplate = {
  title: "Lower B",
  focus: "Unterkoerper Volumen",
  exercises: [
    exercise("Kreuzheben Rumaenisch", 1, 10, "leicht", 3, 6, 10, "heavy"),
    exercise("Beinpresse", 1, 10, "leicht", 3, 8, 12, "heavy"),
    exercise("Beinbeuger liegend", 1, 12, "leicht", 2, 8, 12, "isolation"),
    exercise("Adduktorenmaschine", 1, 15, "leicht", 2, 12, 20, "isolation"),
    exercise("Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation")
  ]
};

const upperC: DayTemplate = {
  title: "Upper C",
  focus: "Oberkoerper Pump",
  exercises: [
    exercise("Brustpresse", 1, 10, "leicht", 2, 8, 12, "medium"),
    exercise("Ruderzug Maschine", 1, 10, "leicht", 2, 8, 12, "medium"),
    exercise("Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Reverse Pec Deck", 1, 15, "leicht", 3, 12, 20, "isolation"),
    exercise("Trizepsdruecken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation"),
    exercise("Bizepscurl Maschine", 1, 12, "leicht", 2, 8, 12, "isolation")
  ]
};

const mobility: DayTemplate = {
  title: "Mobility & Core",
  focus: "Aktive Erholung",
  exercises: [
    exercise("Mobility Flow", 0, 10, "leicht", 2, 8, 12, "medium"),
    exercise("Bauchpresse liegend", 1, 15, "leicht", 3, 10, 20, "isolation"),
    exercise("45-Grad Rueckenstrecker", 1, 12, "leicht", 2, 10, 15, "medium"),
    exercise("Wadenpresse stehend", 1, 15, "leicht", 2, 10, 20, "isolation")
  ]
};

function exercise(
  name: string,
  warmupSets: number,
  warmupReps: number,
  warmupIntensity: string,
  workingSets: number,
  repMin: number,
  repMax: number,
  category: ExerciseTemplate["category"]
): ExerciseTemplate {
  return { name, warmupSets, warmupReps, warmupIntensity, workingSets, repMin, repMax, category };
}

export function resolveSplit(daysPerWeek: number, preference: SplitPreference): ResolvedSplit {
  if (preference !== "AUTO") return preference;
  if (daysPerWeek <= 3) return "FULL_BODY";
  if (daysPerWeek === 4) return "UPPER_LOWER";
  return "PPL";
}

export function validateSplit(daysPerWeek: number, split: ResolvedSplit) {
  if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) return false;
  if (split === "FULL_BODY") return daysPerWeek <= 3;
  if (split === "UPPER_LOWER") return daysPerWeek >= 2 && daysPerWeek <= 5;
  return daysPerWeek >= 3;
}

function templatesFor(daysPerWeek: number, split: ResolvedSplit): DayTemplate[] {
  if (split === "FULL_BODY") return [fullBodyA, fullBodyB, fullBodyC].slice(0, daysPerWeek);
  if (split === "UPPER_LOWER") return [upperA, lowerA, upperB, lowerB, upperC].slice(0, daysPerWeek);
  return [pushA, pullA, legsA, pushB, pullB, legsB, mobility].slice(0, daysPerWeek);
}

export function planName(daysPerWeek: number, split: ResolvedSplit) {
  if (split === "FULL_BODY") return `Ganzkoerper ${daysPerWeek} ${daysPerWeek === 1 ? "Tag" : "Tage"}`;
  if (split === "UPPER_LOWER") return `Upper/Lower ${daysPerWeek} Tage`;
  if (daysPerWeek === 7) return "PPL 6 Tage + Mobility";
  return `PPL ${daysPerWeek} Tage`;
}

export function buildOnboardingPlan(daysPerWeek: number, preference: SplitPreference) {
  const split = resolveSplit(daysPerWeek, preference);
  if (!validateSplit(daysPerWeek, split)) return null;
  const days = templatesFor(daysPerWeek, split);

  return {
    name: planName(daysPerWeek, split),
    description: `Im Onboarding erstellt: ${daysPerWeek} ${daysPerWeek === 1 ? "Trainingstag" : "Trainingstage"} pro Woche`,
    split,
    days: days.map((day, dayIndex) => ({
      weekday: weekdays[dayIndex],
      title: day.title,
      focus: day.focus,
      sortOrder: dayIndex + 1,
      exercises: day.exercises.map((template, exerciseIndex) => ({
        ...template,
        sortOrder: exerciseIndex + 1
      }))
    }))
  };
}
