CREATE TYPE "CardioActivityType" AS ENUM ('TREADMILL', 'ROWING', 'STEPPER', 'CYCLING');

-- CardioLog initially belonged to a strength workout. Convert the table to
-- standalone cardio sessions while retaining any existing entries.
ALTER TABLE "CardioLog" DROP CONSTRAINT "CardioLog_workoutLogId_fkey";
DROP INDEX "CardioLog_workoutLogId_idx";

ALTER TABLE "CardioLog"
ADD COLUMN "userId" TEXT,
ADD COLUMN "performedAt" TIMESTAMP(3),
ADD COLUMN "distanceKm" DECIMAL(8,2),
ADD COLUMN "caloriesKcal" INTEGER,
ADD COLUMN "averageHeartRateBpm" INTEGER,
ADD COLUMN "intensityZone" INTEGER,
ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "CardioLog"
SET
  "userId" = "WorkoutLog"."userId",
  "performedAt" = "WorkoutLog"."performedAt"
FROM "WorkoutLog"
WHERE "WorkoutLog"."id" = "CardioLog"."workoutLogId";

ALTER TABLE "CardioLog"
ALTER COLUMN "userId" SET NOT NULL,
ALTER COLUMN "performedAt" SET NOT NULL,
ALTER COLUMN "activityType" TYPE "CardioActivityType"
USING "activityType"::"CardioActivityType",
DROP COLUMN "workoutLogId",
DROP COLUMN "sortOrder";

ALTER TABLE "CardioLog" ALTER COLUMN "updatedAt" DROP DEFAULT;

CREATE INDEX "CardioLog_userId_performedAt_idx" ON "CardioLog"("userId", "performedAt");

ALTER TABLE "CardioLog"
ADD CONSTRAINT "CardioLog_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
