export type ProgressionRecommendation =
  | "increase_weight"
  | "same_weight"
  | "lower_weight"
  | "not_enough_data";

export type ProgressionInput = {
  workingSetTarget: number;
  repMin: number;
  repMax: number;
  reps: number[];
};

export function calculateProgression(input: ProgressionInput): ProgressionRecommendation {
  const workingReps = input.reps.filter((reps) => Number.isFinite(reps));
  if (workingReps.length < input.workingSetTarget) return "not_enough_data";

  const latest = workingReps.slice(0, input.workingSetTarget);
  if (latest.every((reps) => reps >= input.repMax)) return "increase_weight";

  const belowMin = latest.filter((reps) => reps < input.repMin).length;
  if (belowMin >= Math.ceil(input.workingSetTarget / 2)) return "lower_weight";

  return "same_weight";
}

export function progressionMessage(recommendation: ProgressionRecommendation) {
  switch (recommendation) {
    case "increase_weight":
      return "Du hast in jedem Arbeitssatz die obere Wiederholungsgrenze erreicht. Erhöhe nächstes Mal das Gewicht.";
    case "lower_weight":
      return "Die meisten Arbeitssätze lagen unter dem Zielbereich. Senke das Gewicht nächstes Mal leicht.";
    case "same_weight":
      return "Bleib beim gleichen Gewicht, bis jeder Arbeitssatz die obere Wiederholungsgrenze erreicht.";
    default:
      return "Logge mehr Arbeitssätze, um eine zuverlässige Empfehlung zu bekommen.";
  }
}
