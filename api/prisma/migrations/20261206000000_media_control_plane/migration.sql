BEGIN;

CREATE TYPE "JobStatus" AS ENUM ('QUEUED','DISPATCHING','RUNNING','SUCCEEDED','FAILED','CANCELLED');
CREATE TYPE "AttemptStatus" AS ENUM ('STARTING','RUNNING','SUCCEEDED','FAILED','EXPIRED','CANCELLED');

CREATE TABLE "Organization" (id UUID PRIMARY KEY);
CREATE TABLE "Project" (
  id UUID PRIMARY KEY,
  "organizationId" UUID NOT NULL REFERENCES "Organization"(id) ON UPDATE CASCADE,
  name TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Project_organizationId_idx" ON "Project" ("organizationId");

CREATE TABLE "MediaAsset" (
  id UUID PRIMARY KEY,
  "projectId" UUID NOT NULL REFERENCES "Project"(id) ON UPDATE CASCADE,
  key TEXT NOT NULL UNIQUE,
  "uploadId" TEXT,
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  "contentType" TEXT NOT NULL,
  ready BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("projectId", id)
);
CREATE INDEX "MediaAsset_projectId_idx" ON "MediaAsset" ("projectId");

CREATE TABLE "ProjectRevision" (
  id UUID PRIMARY KEY,
  "projectId" UUID NOT NULL REFERENCES "Project"(id) ON UPDATE CASCADE,
  "assetId" UUID NOT NULL REFERENCES "MediaAsset"(id) ON UPDATE CASCADE,
  "transcriptKey" TEXT NOT NULL UNIQUE,
  transcript JSONB NOT NULL,
  settings JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("projectId", id),
  FOREIGN KEY ("projectId", "assetId") REFERENCES "MediaAsset" ("projectId", id)
);
CREATE INDEX "ProjectRevision_projectId_createdAt_idx" ON "ProjectRevision" ("projectId", "createdAt");

CREATE TABLE "MediaJob" (
  id UUID PRIMARY KEY,
  "projectId" UUID NOT NULL REFERENCES "Project"(id) ON UPDATE CASCADE,
  "assetId" UUID REFERENCES "MediaAsset"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "revisionId" UUID REFERENCES "ProjectRevision"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  kind TEXT NOT NULL,
  provider TEXT NOT NULL,
  status "JobStatus" NOT NULL DEFAULT 'QUEUED',
  settings JSONB NOT NULL,
  fence INTEGER NOT NULL DEFAULT 0 CHECK (fence >= 0),
  "requestKey" TEXT NOT NULL,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3 CHECK ("maxAttempts" > 0),
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  UNIQUE ("projectId", "requestKey"),
  FOREIGN KEY ("projectId", "assetId") REFERENCES "MediaAsset" ("projectId", id),
  FOREIGN KEY ("projectId", "revisionId") REFERENCES "ProjectRevision" ("projectId", id)
);
CREATE INDEX "MediaJob_status_availableAt_idx" ON "MediaJob" (status, "availableAt");
CREATE INDEX "MediaJob_provider_status_idx" ON "MediaJob" (provider, status);

CREATE TABLE "MediaJobAttempt" (
  id UUID PRIMARY KEY,
  "jobId" UUID NOT NULL REFERENCES "MediaJob"(id) ON UPDATE CASCADE,
  fence INTEGER NOT NULL CHECK (fence > 0),
  status "AttemptStatus" NOT NULL DEFAULT 'STARTING',
  "providerExecutionId" TEXT,
  deadline TIMESTAMP(3) NOT NULL,
  "errorCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  UNIQUE ("jobId", fence),
  UNIQUE ("jobId", id)
);
CREATE INDEX "MediaJobAttempt_status_deadline_idx" ON "MediaJobAttempt" (status, deadline);

CREATE TABLE "RenderOutput" (
  id UUID PRIMARY KEY,
  "jobId" UUID NOT NULL REFERENCES "MediaJob"(id) ON UPDATE CASCADE,
  "attemptId" UUID NOT NULL REFERENCES "MediaJobAttempt"(id) ON UPDATE CASCADE,
  name TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("attemptId", name),
  FOREIGN KEY ("jobId", "attemptId") REFERENCES "MediaJobAttempt" ("jobId", id)
);

CREATE TABLE "OutboxEvent" (
  id UUID PRIMARY KEY,
  topic TEXT NOT NULL,
  payload JSONB NOT NULL,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedAt" TIMESTAMP(3)
);
CREATE INDEX "OutboxEvent_publishedAt_availableAt_idx" ON "OutboxEvent" ("publishedAt", "availableAt");

CREATE TABLE "ProcessedEvent" (
  id UUID PRIMARY KEY,
  topic TEXT NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMIT;
