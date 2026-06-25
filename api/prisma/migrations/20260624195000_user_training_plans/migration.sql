ALTER TABLE "TrainingDay" ADD COLUMN "userId" TEXT;

DROP INDEX IF EXISTS "TrainingDay_weekday_key";

CREATE UNIQUE INDEX "TrainingDay_userId_weekday_key" ON "TrainingDay"("userId", "weekday");

ALTER TABLE "TrainingDay"
ADD CONSTRAINT "TrainingDay_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
