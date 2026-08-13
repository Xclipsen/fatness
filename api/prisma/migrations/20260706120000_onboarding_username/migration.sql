ALTER TABLE "User" ADD COLUMN "username" TEXT;
ALTER TABLE "User" ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3);

UPDATE "User"
SET "onboardingCompletedAt" = CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
