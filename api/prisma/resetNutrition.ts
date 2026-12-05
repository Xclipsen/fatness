import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.$transaction([
    prisma.foodAnalysis.deleteMany(),
    prisma.mealLogItem.deleteMany(),
    prisma.mealLog.deleteMany(),
    prisma.recipeIngredient.deleteMany(),
    prisma.recipe.deleteMany(),
    prisma.waterLog.deleteMany(),
    prisma.bodyWeightLog.deleteMany(),
    prisma.nutritionProfile.deleteMany(),
    prisma.foodItem.deleteMany()
  ]);

  console.log("Nutrition data reset in testing database.");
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
