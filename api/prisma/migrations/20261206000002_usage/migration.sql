BEGIN;
ALTER TABLE "MediaJobAttempt" ADD COLUMN "startedAt" TIMESTAMP(3);
CREATE TABLE "UsageRecord" (
  "jobId" UUID PRIMARY KEY REFERENCES "MediaJob"(id) ON UPDATE CASCADE,
  "organizationId" UUID NOT NULL REFERENCES "Organization"(id) ON UPDATE CASCADE,
  "computeMillis" INTEGER NOT NULL CHECK ("computeMillis" >= 0),
  "outputBytes" BIGINT NOT NULL CHECK ("outputBytes" >= 0),
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "UsageRecord_organizationId_recordedAt_idx" ON "UsageRecord" ("organizationId", "recordedAt");
COMMIT;
