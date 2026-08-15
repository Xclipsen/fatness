import { z } from "zod";

const weekdaySchema = z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);

const importedExerciseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  warmupSets: z.number().int().min(0).max(5).default(1),
  warmupReps: z.number().int().min(1).max(50).default(10),
  warmupIntensity: z.string().trim().min(1).max(40).default("leicht"),
  workingSets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  category: z.enum(["heavy", "medium", "isolation"]).default("medium")
}).strict().refine((exercise) => exercise.repMin <= exercise.repMax, {
  message: "repMin darf nicht größer als repMax sein",
  path: ["repMin"]
});

const importedDaySchema = z.object({
  weekday: weekdaySchema.nullable().optional(),
  title: z.string().trim().min(1).max(100),
  focus: z.string().trim().min(1).max(160),
  exercises: z.array(importedExerciseSchema).max(20)
}).strict();

export const trainingPlanImportSchema = z.object({
  version: z.literal(1),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  days: z.array(importedDaySchema).min(1).max(14)
}).strict()
  .refine(
    (plan) => plan.days.reduce((total, day) => total + day.exercises.length, 0) <= 100,
    { message: "Ein Plan darf höchstens 100 Übungen enthalten", path: ["days"] }
  )
  .superRefine((plan, context) => {
    const assigned = new Set<string>();
    plan.days.forEach((day, index) => {
      if (!day.weekday) return;
      if (assigned.has(day.weekday)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Ein Wochentag darf nur einmal belegt sein",
          path: ["days", index, "weekday"]
        });
      }
      assigned.add(day.weekday);
    });
  });

export type TrainingPlanImport = z.infer<typeof trainingPlanImportSchema>;
