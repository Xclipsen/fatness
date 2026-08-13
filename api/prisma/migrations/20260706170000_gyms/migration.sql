CREATE TABLE "Gym" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Gym_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "User" ADD COLUMN "activeGymId" TEXT;
ALTER TABLE "WorkoutLog" ADD COLUMN "gymId" TEXT;
ALTER TABLE "ActiveWorkout" ADD COLUMN "gymId" TEXT;
ALTER TABLE "ExerciseSetPreset" ADD COLUMN "gymId" TEXT;

INSERT INTO "Gym" ("id", "userId", "name")
SELECT lower(substr(md5("User"."id" || ':standard-gym'), 1, 8) || '-' || substr(md5("User"."id" || ':standard-gym'), 9, 4) || '-4' || substr(md5("User"."id" || ':standard-gym'), 14, 3) || '-8' || substr(md5("User"."id" || ':standard-gym'), 18, 3) || '-' || substr(md5("User"."id" || ':standard-gym'), 21, 12)), "User"."id", 'Standard'
FROM "User" ON CONFLICT DO NOTHING;

UPDATE "User" SET "activeGymId" = "Gym"."id" FROM "Gym" WHERE "Gym"."userId" = "User"."id" AND "Gym"."name" = 'Standard' AND "User"."activeGymId" IS NULL;
UPDATE "WorkoutLog" SET "gymId" = "Gym"."id" FROM "Gym" WHERE "Gym"."userId" = "WorkoutLog"."userId" AND "Gym"."name" = 'Standard' AND "WorkoutLog"."gymId" IS NULL;
UPDATE "ActiveWorkout" SET "gymId" = "Gym"."id" FROM "Gym" WHERE "Gym"."userId" = "ActiveWorkout"."userId" AND "Gym"."name" = 'Standard' AND "ActiveWorkout"."gymId" IS NULL;
UPDATE "ExerciseSetPreset" SET "gymId" = "Gym"."id" FROM "Exercise" JOIN "TrainingDay" ON "TrainingDay"."id" = "Exercise"."trainingDayId" JOIN "TrainingPlan" ON "TrainingPlan"."id" = "TrainingDay"."trainingPlanId" JOIN "Gym" ON "Gym"."userId" = "TrainingPlan"."ownerUserId" AND "Gym"."name" = 'Standard' WHERE "Exercise"."id" = "ExerciseSetPreset"."exerciseId" AND "TrainingPlan"."ownerUserId" IS NOT NULL AND "ExerciseSetPreset"."gymId" IS NULL;
DELETE FROM "ExerciseSetPreset" WHERE "gymId" IS NULL;

ALTER TABLE "WorkoutLog" ALTER COLUMN "gymId" SET NOT NULL;
ALTER TABLE "ActiveWorkout" ALTER COLUMN "gymId" SET NOT NULL;
ALTER TABLE "ExerciseSetPreset" ALTER COLUMN "gymId" SET NOT NULL;
DROP INDEX IF EXISTS "ExerciseSetPreset_exerciseId_setType_setNumber_key";
CREATE INDEX "Gym_userId_idx" ON "Gym"("userId");
CREATE UNIQUE INDEX "Gym_userId_name_key" ON "Gym"("userId", "name");
CREATE INDEX "WorkoutLog_userId_gymId_idx" ON "WorkoutLog"("userId", "gymId");
CREATE UNIQUE INDEX "ExerciseSetPreset_gymId_exerciseId_setType_setNumber_key" ON "ExerciseSetPreset"("gymId", "exerciseId", "setType", "setNumber");
ALTER TABLE "User" ADD CONSTRAINT "User_activeGymId_fkey" FOREIGN KEY ("activeGymId") REFERENCES "Gym"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Gym" ADD CONSTRAINT "Gym_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkoutLog" ADD CONSTRAINT "WorkoutLog_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ActiveWorkout" ADD CONSTRAINT "ActiveWorkout_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExerciseSetPreset" ADD CONSTRAINT "ExerciseSetPreset_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
