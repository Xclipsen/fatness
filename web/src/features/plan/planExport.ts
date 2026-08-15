import type { TrainingPlan } from "../../core/models/types";
import { weekdayLabel } from "../../core/models/date";

export function formatTrainingPlanExport(plan: TrainingPlan) {
  const lines = [plan.name];
  if (plan.description) lines.push(plan.description);

  plan.days.forEach((day, dayIndex) => {
    lines.push("", `Tag ${dayIndex + 1}: ${day.title}`, `Wochentag: ${day.weekday ? weekdayLabel(day.weekday) : "Nicht fest eingeplant"}`, `Fokus: ${day.focus}`);
    if (day.exercises.length === 0) {
      lines.push("Noch keine Übungen.");
      return;
    }

    day.exercises.forEach((exercise, exerciseIndex) => {
      lines.push(`${exerciseIndex + 1}. ${exercise.name} - ${exercise.workingSets} Sätze × ${exercise.repRange.min}-${exercise.repRange.max} Wdh.`);
      if (exercise.warmup.sets > 0) {
        const intensity = exercise.warmup.intensity ? `, ${exercise.warmup.intensity}` : "";
        lines.push(`   Aufwärmen: ${exercise.warmup.sets} × ${exercise.warmup.reps} Wdh.${intensity}`);
      }
    });
  });

  return lines.join("\n");
}
