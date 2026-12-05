-- Keep existing workout history untouched while adding explicit weekly schedule credit.
ALTER TABLE "ActiveWorkout" ADD COLUMN "scheduledForDate" DATE;
ALTER TABLE "WorkoutLog" ADD COLUMN "scheduledForDate" DATE;

-- Only supported weekday keys remain scheduled.
UPDATE "TrainingDay"
SET "weekday" = NULL
WHERE "weekday" IS NOT NULL
  AND "weekday" NOT IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday');

-- Keep the first assignment by plan order and make later duplicates flexible.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "trainingPlanId", "weekday"
      ORDER BY "sortOrder", "id"
    ) AS position
  FROM "TrainingDay"
  WHERE "weekday" IS NOT NULL
)
UPDATE "TrainingDay"
SET "weekday" = NULL
FROM ranked
WHERE "TrainingDay"."id" = ranked."id"
  AND ranked.position > 1;

CREATE TABLE "TrainingDaySkip" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "trainingDayId" TEXT NOT NULL,
  "scheduledForDate" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TrainingDaySkip_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkoutLog_userId_scheduledForDate_idx" ON "WorkoutLog"("userId", "scheduledForDate");
CREATE UNIQUE INDEX "TrainingDaySkip_userId_scheduledForDate_key" ON "TrainingDaySkip"("userId", "scheduledForDate");
CREATE INDEX "TrainingDaySkip_trainingDayId_idx" ON "TrainingDaySkip"("trainingDayId");

ALTER TABLE "TrainingDaySkip"
ADD CONSTRAINT "TrainingDaySkip_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrainingDaySkip"
ADD CONSTRAINT "TrainingDaySkip_trainingDayId_fkey"
FOREIGN KEY ("trainingDayId") REFERENCES "TrainingDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;
