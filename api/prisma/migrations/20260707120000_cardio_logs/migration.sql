CREATE TABLE "CardioLog" (
    "id" TEXT NOT NULL,
    "workoutLogId" TEXT NOT NULL,
    "activityType" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL,
    CONSTRAINT "CardioLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CardioLog_workoutLogId_idx" ON "CardioLog"("workoutLogId");
ALTER TABLE "CardioLog" ADD CONSTRAINT "CardioLog_workoutLogId_fkey" FOREIGN KEY ("workoutLogId") REFERENCES "WorkoutLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;
