-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';
ALTER TABLE "User" ADD COLUMN "activeTrainingPlanId" TEXT;

-- CreateTable
CREATE TABLE "TrainingPlan" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExerciseSetPreset" (
    "id" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "setType" TEXT NOT NULL,
    "setNumber" INTEGER NOT NULL,
    "weightKg" DECIMAL(65,30),
    "reps" INTEGER,
    "rir" INTEGER,
    "updatedFromWorkoutLogId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExerciseSetPreset_pkey" PRIMARY KEY ("id")
);

-- Backfill plan ownership.
ALTER TABLE "TrainingDay" ADD COLUMN "trainingPlanId" TEXT;

INSERT INTO "TrainingPlan" ("id", "ownerUserId", "name", "description", "isTemplate")
VALUES (
    '00000000-0000-4000-8000-000000000001',
    NULL,
    'Standard PPL',
    'Nicht löschbarer Standard-Trainingsplan',
    true
);

UPDATE "TrainingDay"
SET "trainingPlanId" = '00000000-0000-4000-8000-000000000001'
WHERE "userId" IS NULL;

INSERT INTO "TrainingPlan" ("id", "ownerUserId", "name", "description", "isTemplate")
SELECT
    lower(
        substr(md5("User"."id"), 1, 8) || '-' ||
        substr(md5("User"."id"), 9, 4) || '-4' ||
        substr(md5("User"."id"), 14, 3) || '-8' ||
        substr(md5("User"."id"), 18, 3) || '-' ||
        substr(md5("User"."id"), 21, 12)
    ),
    "User"."id",
    'Mein Trainingsplan',
    NULL,
    false
FROM "User"
WHERE EXISTS (
    SELECT 1 FROM "TrainingDay" WHERE "TrainingDay"."userId" = "User"."id"
);

UPDATE "TrainingDay"
SET "trainingPlanId" = lower(
    substr(md5("TrainingDay"."userId"), 1, 8) || '-' ||
    substr(md5("TrainingDay"."userId"), 9, 4) || '-4' ||
    substr(md5("TrainingDay"."userId"), 14, 3) || '-8' ||
    substr(md5("TrainingDay"."userId"), 18, 3) || '-' ||
    substr(md5("TrainingDay"."userId"), 21, 12)
)
WHERE "userId" IS NOT NULL;

UPDATE "User"
SET "activeTrainingPlanId" = lower(
    substr(md5("User"."id"), 1, 8) || '-' ||
    substr(md5("User"."id"), 9, 4) || '-4' ||
    substr(md5("User"."id"), 14, 3) || '-8' ||
    substr(md5("User"."id"), 18, 3) || '-' ||
    substr(md5("User"."id"), 21, 12)
)
WHERE EXISTS (
    SELECT 1 FROM "TrainingPlan"
    WHERE "TrainingPlan"."ownerUserId" = "User"."id"
);

ALTER TABLE "TrainingDay" ALTER COLUMN "trainingPlanId" SET NOT NULL;

-- Replace old TrainingDay ownership constraints.
ALTER TABLE "TrainingDay" DROP CONSTRAINT IF EXISTS "TrainingDay_userId_fkey";
DROP INDEX IF EXISTS "TrainingDay_userId_weekday_key";
ALTER TABLE "TrainingDay" DROP COLUMN IF EXISTS "userId";

-- CreateIndex
CREATE INDEX "TrainingPlan_ownerUserId_idx" ON "TrainingPlan"("ownerUserId");
CREATE UNIQUE INDEX "TrainingDay_trainingPlanId_weekday_key" ON "TrainingDay"("trainingPlanId", "weekday");
CREATE UNIQUE INDEX "TrainingDay_trainingPlanId_sortOrder_key" ON "TrainingDay"("trainingPlanId", "sortOrder");
CREATE UNIQUE INDEX "ExerciseSetPreset_exerciseId_setType_setNumber_key" ON "ExerciseSetPreset"("exerciseId", "setType", "setNumber");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_activeTrainingPlanId_fkey" FOREIGN KEY ("activeTrainingPlanId") REFERENCES "TrainingPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TrainingPlan" ADD CONSTRAINT "TrainingPlan_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingDay" ADD CONSTRAINT "TrainingDay_trainingPlanId_fkey" FOREIGN KEY ("trainingPlanId") REFERENCES "TrainingPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExerciseSetPreset" ADD CONSTRAINT "ExerciseSetPreset_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExerciseSetPreset" ADD CONSTRAINT "ExerciseSetPreset_updatedFromWorkoutLogId_fkey" FOREIGN KEY ("updatedFromWorkoutLogId") REFERENCES "WorkoutLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
