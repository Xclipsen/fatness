-- CreateEnum
CREATE TYPE "RestNotificationStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'CANCELED');

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RestNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activeWorkoutId" TEXT NOT NULL,
    "timerKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "RestNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RestNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");
CREATE UNIQUE INDEX "RestNotification_activeWorkoutId_timerKey_key" ON "RestNotification"("activeWorkoutId", "timerKey");
CREATE INDEX "RestNotification_status_dueAt_idx" ON "RestNotification"("status", "dueAt");
CREATE INDEX "RestNotification_userId_idx" ON "RestNotification"("userId");

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RestNotification" ADD CONSTRAINT "RestNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RestNotification" ADD CONSTRAINT "RestNotification_activeWorkoutId_fkey" FOREIGN KEY ("activeWorkoutId") REFERENCES "ActiveWorkout"("id") ON DELETE CASCADE ON UPDATE CASCADE;
