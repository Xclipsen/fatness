import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const standardPlanId = "00000000-0000-4000-8000-000000000001";

const plan = [
  {
    weekday: "monday",
    title: "Push A",
    focus: "Brust-Fokus",
    sortOrder: 1,
    exercises: [
      ["Brustpresse", 1, 10, "leicht", 3, 6, 10, "heavy"],
      ["Schulterpresse", 1, 8, "leicht", 2, 6, 10, "heavy"],
      ["Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"],
      ["Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["Trizepsdrücken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation"]
    ]
  },
  {
    weekday: "tuesday",
    title: "Pull A",
    focus: "Rückendichte",
    sortOrder: 2,
    exercises: [
      ["Ruderzug Maschine", 1, 10, "leicht", 3, 6, 10, "heavy"],
      ["Latzug Maschine", 1, 8, "leicht", 2, 8, 12, "medium"],
      ["Reverse Pec Deck / hintere Schulter am Kabel", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["Bizepscurl Maschine", 1, 12, "leicht", 3, 8, 12, "isolation"]
    ]
  },
  {
    weekday: "wednesday",
    title: "Beine A",
    focus: "Quadrizeps-Fokus",
    sortOrder: 3,
    exercises: [
      ["Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 3, 5, 8, "heavy"],
      ["Beinstrecker Maschine", 1, 12, "leicht", 3, 10, 15, "isolation"],
      ["Beinbeuger liegend", 1, 12, "leicht", 2, 8, 12, "isolation"],
      ["Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"],
      ["Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation"]
    ]
  },
  {
    weekday: "thursday",
    title: "Push B",
    focus: "Schulter-/Trizeps-Fokus",
    sortOrder: 4,
    exercises: [
      ["Schulterpresse", 1, 10, "leicht", 3, 6, 10, "heavy"],
      ["Dip Maschine mit Unterstützung", 1, 8, "leicht", 3, 8, 12, "medium"],
      ["Brustpresse", 1, 10, "leicht", 2, 8, 12, "medium"],
      ["Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"],
      ["Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["Trizepsdrücken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation"]
    ]
  },
  {
    weekday: "friday",
    title: "Pull B",
    focus: "Lat-/Breiten-Fokus",
    sortOrder: 5,
    exercises: [
      ["Latzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"],
      ["Ruderzug Maschine", 1, 8, "leicht", 2, 8, 12, "medium"],
      ["Reverse Pec Deck / hintere Schulter am Kabel", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["45-Grad Rückenstrecker", 1, 12, "leicht", 2, 10, 15, "medium"],
      ["Bizepscurl Maschine", 1, 12, "leicht", 3, 8, 12, "isolation"]
    ]
  },
  {
    weekday: "saturday",
    title: "Beine B",
    focus: "Beinbeuger-/Gluteus-Fokus",
    sortOrder: 6,
    exercises: [
      ["Beinbeuger liegend", 1, 12, "leicht", 3, 8, 12, "isolation"],
      ["Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 2, 6, 10, "heavy"],
      ["Beinstrecker Maschine", 1, 12, "leicht", 2, 10, 15, "isolation"],
      ["Adduktorenmaschine", 1, 15, "leicht", 2, 12, 20, "isolation"],
      ["Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"],
      ["Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation"]
    ]
  }
] as const;

async function main() {
  const templatePlan = await prisma.trainingPlan.upsert({
    where: { id: standardPlanId },
    update: {
      name: "Standard PPL",
      description: "Nicht löschbarer Standard-Trainingsplan",
      isTemplate: true,
      deletedAt: null
    },
    create: {
      id: standardPlanId,
      name: "Standard PPL",
      description: "Nicht löschbarer Standard-Trainingsplan",
      isTemplate: true
    }
  });

  for (const day of plan) {
    const existing = await prisma.trainingDay.findFirst({
      where: { trainingPlanId: templatePlan.id, weekday: day.weekday }
    });

    const trainingDay = existing
      ? await prisma.trainingDay.update({
          where: { id: existing.id },
          data: {
            title: day.title,
            focus: day.focus,
            sortOrder: day.sortOrder
          }
        })
      : await prisma.trainingDay.create({
          data: {
            trainingPlanId: templatePlan.id,
            weekday: day.weekday,
            title: day.title,
            focus: day.focus,
            sortOrder: day.sortOrder
          }
        });

    await prisma.exercise.deleteMany({ where: { trainingDayId: trainingDay.id } });

    for (const [index, exercise] of day.exercises.entries()) {
      const [name, warmupSets, warmupReps, warmupIntensity, workingSets, repMin, repMax, category] = exercise;
      await prisma.exercise.create({
        data: {
          trainingDayId: trainingDay.id,
          name,
          warmupSets,
          warmupReps,
          warmupIntensity,
          workingSets,
          repMin,
          repMax,
          category,
          sortOrder: index + 1
        }
      });
    }
  }

  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (adminEmails.length > 0) {
    await prisma.user.updateMany({
      where: { email: { in: adminEmails } },
      data: { role: "ADMIN" }
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
