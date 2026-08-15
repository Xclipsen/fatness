CREATE TYPE "CardioActivityType" AS ENUM ('TREADMILL', 'ROWING', 'STEPPER', 'CYCLING');

CREATE TABLE "CardioLog" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "activityType" "CardioActivityType" NOT NULL,
  "performedAt" TIMESTAMP(3) NOT NULL,
  "durationMinutes" INTEGER NOT NULL,
  "distanceKm" DECIMAL(8,2),
  "caloriesKcal" INTEGER,
  "averageHeartRateBpm" INTEGER,
  "intensityZone" INTEGER,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CardioLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CardioLog_userId_performedAt_idx" ON "CardioLog"("userId", "performedAt");

ALTER TABLE "CardioLog"
ADD CONSTRAINT "CardioLog_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
