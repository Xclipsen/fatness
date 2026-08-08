-- Free training-day sequences no longer require a weekday key.
DROP INDEX IF EXISTS "TrainingDay_trainingPlanId_weekday_key";
ALTER TABLE "TrainingDay" ALTER COLUMN "weekday" DROP NOT NULL;

-- Normalize persisted positions before enforcing contiguous, unique ordering.
-- Move days outside their current range first because this table already has a
-- unique order constraint and PostgreSQL checks it during each update.
WITH temporary AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "trainingPlanId"
            ORDER BY "sortOrder", "id"
        ) AS position,
        MAX(ABS("sortOrder")) OVER (PARTITION BY "trainingPlanId") AS order_offset
    FROM "TrainingDay"
)
UPDATE "TrainingDay"
SET "sortOrder" = temporary.order_offset + temporary.position
FROM temporary
WHERE "TrainingDay"."id" = temporary."id";

WITH ranked AS (
    SELECT "id", ROW_NUMBER() OVER (
        PARTITION BY "trainingPlanId"
        ORDER BY "sortOrder", "id"
    ) AS position
    FROM "TrainingDay"
)
UPDATE "TrainingDay"
SET "sortOrder" = ranked.position
FROM ranked
WHERE "TrainingDay"."id" = ranked."id";

WITH ranked AS (
    SELECT "id", ROW_NUMBER() OVER (
        PARTITION BY "trainingDayId"
        ORDER BY "sortOrder", "id"
    ) AS position
    FROM "Exercise"
)
UPDATE "Exercise"
SET "sortOrder" = ranked.position
FROM ranked
WHERE "Exercise"."id" = ranked."id";

CREATE UNIQUE INDEX "Exercise_trainingDayId_sortOrder_key" ON "Exercise"("trainingDayId", "sortOrder");
