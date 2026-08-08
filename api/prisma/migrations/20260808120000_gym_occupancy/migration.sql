CREATE TABLE "GymLocation" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GymLocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GymOccupancySample" (
    "id" TEXT NOT NULL,
    "gymLocationId" TEXT NOT NULL,
    "visitorCount" INTEGER NOT NULL,
    "observedAt" TIMESTAMPTZ(3) NOT NULL,
    "collectedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collectionSlot" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GymOccupancySample_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GymOccupancySample_visitorCount_check" CHECK ("visitorCount" >= 0)
);

CREATE UNIQUE INDEX "GymLocation_name_key" ON "GymLocation"("name");
CREATE UNIQUE INDEX "GymOccupancySample_gymLocationId_collectionSlot_key" ON "GymOccupancySample"("gymLocationId", "collectionSlot");
CREATE INDEX "GymOccupancySample_gymLocationId_observedAt_idx" ON "GymOccupancySample"("gymLocationId", "observedAt");

ALTER TABLE "GymOccupancySample" ADD CONSTRAINT "GymOccupancySample_gymLocationId_fkey"
FOREIGN KEY ("gymLocationId") REFERENCES "GymLocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
