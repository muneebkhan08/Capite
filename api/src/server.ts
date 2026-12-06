import type { Prisma } from "./generated/client.js";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import Fastify, { type FastifyRequest } from "fastify";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import {
  abortUpload, completeUpload, createUpload, db, env, getJson, head, listParts,
  partBytes, prefix, putJson, redis, signedRead, signPart,
} from "./infrastructure.js";
import { providers, requiresRevision, settings, submit, transcript, UUID } from "./contracts.js";
import { ApiError, cancel, claim, dispatchEvent, heartbeat, jobLock, settle } from "./jobs.js";
import { leaseKey } from "./leases.js";

const app = Fastify({ bodyLimit: 20 * 1024 ** 2, disableRequestLogging: true });
const jwks = createRemoteJWKSet(new URL(env("OIDC_JWKS_URL")));
const issuer = env("OIDC_ISSUER");
const audience = env("OIDC_AUDIENCE");
const provider = providers.parse(process.env.COMPUTE_PROVIDER ?? "rabbitmq");
const styles = JSON.parse(await readFile(new URL("../../backend/caption-styles.config.json", import.meta.url), "utf8"));
const summary = {
  assets: { where: { ready: true }, take: 1, orderBy: { createdAt: "desc" }, omit: { key: true, uploadId: true } },
  jobs: { where: { kind: { in: ["TRANSCRIBE", "RETRANSCRIBE", "RENDER"] } },
    take: 10, orderBy: { createdAt: "desc" }, include: { outputs: { omit: { key: true } } } },
} satisfies Prisma.ProjectInclude;
const parameters = z.object({ project: UUID, job: UUID.optional(), id: UUID.optional() });

async function org(request: FastifyRequest) {
  const token = request.headers.authorization?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!token) throw new ApiError(401, "Access token required");
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience, requiredClaims: ["sub", "exp"] });
    return UUID.parse(payload.org_id);
  } catch {
    throw new ApiError(401, "Invalid access token");
  }
}

async function project(request: FastifyRequest) {
  const organizationId = await org(request);
  const { project: id } = parameters.parse(request.params);
  const found = await db.project.findFirst({ where: { id, organizationId, archivedAt: null } });
  if (!found) throw new ApiError(404, "Project unavailable");
  return found;
}

async function asset(request: FastifyRequest) {
  const owner = await project(request);
  const { id } = parameters.required({ id: true }).parse(request.params);
  const found = await db.mediaAsset.findFirst({ where: { id, projectId: owner.id } });
  if (!found) throw new ApiError(404, "Media unavailable");
  return found;
}

app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ApiError) return reply.code(error.statusCode).send({ error: error.message });
  if (error instanceof z.ZodError) return reply.code(400).send({ error: "Invalid input" });
  const status = (error as { statusCode?: number }).statusCode;
  return reply.code(status && status < 500 ? status : 500).send({ error: "Request failed" });
});

app.get("/health", async () => ({ status: "ok" }));
app.get("/v1/styles", async request => { await org(request); return styles; });
app.get("/v1/projects", async request => db.project.findMany({
  where: { organizationId: await org(request), archivedAt: null }, take: 100, orderBy: { createdAt: "desc" },
  include: summary,
}));
app.post("/v1/projects", async request => {
  const organizationId = await org(request);
  const { name } = z.strictObject({ name: z.string().trim().min(1).max(200) }).parse(request.body);
  return db.project.create({ data: { organizationId, name } });
});
app.get("/v1/projects/:project", async request => {
  const owner = await project(request);
  return db.project.findUniqueOrThrow({ where: { id: owner.id }, include: summary });
});
app.delete("/v1/projects/:project", async request => {
  const owner = await project(request);
  await db.project.update({ where: { id: owner.id }, data: { archivedAt: new Date() } });
  const jobs = await db.mediaJob.findMany({ where: {
    projectId: owner.id, status: { in: ["QUEUED", "DISPATCHING", "RUNNING"] },
  } });
  for (const job of jobs) await cancel(owner.id, job.id);
  return { archived: true };
});

app.post("/v1/projects/:project/uploads", async request => {
  const owner = await project(request);
  const { bytes, contentType } = z.strictObject({
    bytes: z.number().int().min(1).max(500 * 1024 ** 2),
    contentType: z.enum(["video/mp4", "video/quicktime", "video/webm"]),
  }).parse(request.body);
  const id = randomUUID();
  const key = `${prefix(owner.organizationId, owner.id)}/media/${id}/source`;
  const { UploadId } = await createUpload(key, contentType);
  if (!UploadId) throw new ApiError(502, "Upload could not be initialized");
  try {
    await db.mediaAsset.create({ data: { id, projectId: owner.id, key, bytes, contentType, uploadId: UploadId } });
  } catch (error) {
    await abortUpload(key, UploadId).catch(() => {});
    throw error;
  }
  return { id, partBytes, parts: Math.ceil(bytes / partBytes) };
});

app.post("/v1/projects/:project/uploads/:id/parts", async request => {
  const media = await asset(request);
  const { part } = z.strictObject({ part: z.number().int().min(1) }).parse(request.body);
  if (!media.uploadId || media.ready || part > Math.ceil(media.bytes / partBytes)) {
    throw new ApiError(409, "Upload part unavailable");
  }
  return { url: await signPart(media.key, media.uploadId, part, Math.min(partBytes, media.bytes - (part - 1) * partBytes)) };
});

app.get("/v1/projects/:project/uploads/:id/parts", async request => {
  const media = await asset(request);
  const uploadId = media.uploadId;
  if (!uploadId || media.ready) throw new ApiError(409, "Upload unavailable");
  return Promise.all(Array.from({ length: Math.ceil(media.bytes / partBytes) }, async (_, i) =>
    signPart(media.key, uploadId, i + 1, Math.min(partBytes, media.bytes - i * partBytes)),
  ));
});

app.post("/v1/projects/:project/uploads/:id/complete", async request => {
  const media = await asset(request);
  if (media.ready) return { id: media.id, ready: true };
  if (!media.uploadId) throw new ApiError(409, "Upload unavailable");
  if ((await head(media.key).catch(() => null))?.ContentLength !== media.bytes) {
    const { Parts } = await listParts(media.key, media.uploadId);
    const count = Math.ceil(media.bytes / partBytes);
    const sorted = (Parts ?? []).slice().sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0));
    if (sorted.length !== count || sorted.some((part, i) =>
      !part.ETag || part.PartNumber !== i + 1 || part.Size !== Math.min(partBytes, media.bytes - i * partBytes))) {
      throw new ApiError(409, "Uploaded parts do not match declared size");
    }
    await completeUpload(media.key, media.uploadId, sorted.map(part =>
      ({ ETag: part.ETag!, PartNumber: part.PartNumber! })));
  }
  if ((await head(media.key)).ContentLength !== media.bytes) throw new ApiError(409, "Upload size mismatch");
  await db.mediaAsset.update({ where: { id: media.id }, data: { ready: true, uploadId: null } });
  return { id: media.id, ready: true };
});

app.delete("/v1/projects/:project/uploads/:id", async request => {
  const media = await asset(request);
  if (media.ready) throw new ApiError(409, "Upload already complete");
  if (media.uploadId) {
    await abortUpload(media.key, media.uploadId);
    await db.mediaAsset.update({
      where: { id: media.id }, data: { uploadId: null },
    });
  }
  return { aborted: true };
});

app.get("/v1/projects/:project/media/:id", async request => {
  const media = await asset(request);
  if (!media.ready) throw new ApiError(409, "Upload incomplete");
  return { url: await signedRead(media.key) };
});

const revisionData = z.strictObject({
  assetId: UUID,
  transcript: transcript.optional(),
  transcriptJobId: UUID.optional(),
  settings,
}).refine(value => Boolean(value.transcript) !== Boolean(value.transcriptJobId));

app.post("/v1/projects/:project/revisions", async request => {
  const owner = await project(request);
  const data = revisionData.parse(request.body);
  const media = await db.mediaAsset.findFirst({ where: { id: data.assetId, projectId: owner.id, ready: true } });
  if (!media) throw new ApiError(404, "Media unavailable");
  let content = data.transcript;
  if (!content) {
    const output = await db.renderOutput.findFirst({
      where: { name: "transcript.json", job: { id: data.transcriptJobId, projectId: owner.id, assetId: media.id, status: "SUCCEEDED" } },
    });
    if (!output) throw new ApiError(404, "Transcript unavailable");
    content = transcript.parse(await getJson(output.key));
  }
  const id = randomUUID();
  const transcriptKey = `${prefix(owner.organizationId, owner.id)}/revisions/${id}/transcript.json`;
  await putJson(transcriptKey, content);
  await putJson(`${prefix(owner.organizationId, owner.id)}/revisions/${id}/settings.json`, data.settings);
  return db.projectRevision.create({
    data: { id, projectId: owner.id, assetId: media.id, transcriptKey, transcript: content, settings: data.settings },
    omit: { transcriptKey: true },
  });
});

app.get("/v1/projects/:project/revisions", async request => {
  const owner = await project(request);
  return db.projectRevision.findMany({
    where: { projectId: owner.id }, orderBy: { createdAt: "desc" }, take: 100,
    omit: { transcript: true, transcriptKey: true },
  });
});

app.get("/v1/projects/:project/revisions/:id", async request => {
  const owner = await project(request);
  const { id } = parameters.required({ id: true }).parse(request.params);
  const revision = await db.projectRevision.findFirst({ where: { id, projectId: owner.id }, omit: { transcriptKey: true } });
  if (!revision) throw new ApiError(404, "Revision unavailable");
  return revision;
});

app.post("/v1/projects/:project/jobs", async request => {
  const owner = await project(request);
  const data = submit.parse(request.body);
  if (requiresRevision(data.kind) !== Boolean(data.revisionId)) throw new ApiError(400, "Invalid revision selection");
  const revision = data.revisionId && await db.projectRevision.findFirst({
    where: { id: data.revisionId, projectId: owner.id },
  });
  if (data.revisionId && !revision) throw new ApiError(404, "Revision unavailable");
  if (revision && data.assetId && revision.assetId !== data.assetId) throw new ApiError(400, "Media does not match revision");
  const assetId = (revision && revision.assetId) || data.assetId;
  if (!assetId || !await db.mediaAsset.findFirst({ where: { id: assetId, projectId: owner.id, ready: true } })) {
    throw new ApiError(404, "Media unavailable");
  }
  const options = revision ? {
    ...settings.parse(revision.settings),
    ...(data.kind === "EXPORT_SUBTITLES" ? { exportFormat: data.settings?.exportFormat ?? "srt" } : {}),
  } : data.settings ?? {};
  return db.$transaction(async tx => {
    const active = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Project" WHERE id = ${owner.id}::uuid AND "archivedAt" IS NULL FOR UPDATE
    `;
    if (!active.length) throw new ApiError(404, "Project unavailable");
    const existing = await tx.mediaJob.findUnique({
      where: { projectId_requestKey: { projectId: owner.id, requestKey: data.requestKey } },
    });
    if (existing) {
      if (existing.kind !== data.kind || existing.assetId !== assetId || existing.revisionId !== (data.revisionId ?? null)
        || JSON.stringify(settings.parse(existing.settings)) !== JSON.stringify(settings.parse(options))) {
        throw new ApiError(409, "Request key already used");
      }
      return existing;
    }
    const job = await tx.mediaJob.create({
      data: { projectId: owner.id, assetId, revisionId: data.revisionId, kind: data.kind,
        settings: options, requestKey: data.requestKey, provider },
    });
    await dispatchEvent(tx, job);
    return job;
  });
});

app.get("/v1/projects/:project/jobs/:job", async request => {
  const owner = await project(request);
  const { job } = parameters.required({ job: true }).parse(request.params);
  const record = await db.mediaJob.findFirst({
    where: { id: job, projectId: owner.id },
    include: { attempts: { orderBy: { fence: "desc" }, take: 1 }, outputs: { omit: { key: true } } },
  });
  if (!record) throw new ApiError(404, "Job unavailable");
  const latest = record.attempts[0];
  const progress = record.status === "SUCCEEDED" ? 100 : record.status === "RUNNING" && latest
    ? Number(await redis.hget(leaseKey(latest.id), "progress").catch(() => null)) : 0;
  return { ...record, progress };
});

app.get("/v1/projects/:project/jobs/:job/transcript", async request => {
  const owner = await project(request);
  const { job } = parameters.required({ job: true }).parse(request.params);
  const output = await db.renderOutput.findFirst({
    where: { jobId: job, name: "transcript.json", job: { projectId: owner.id, status: "SUCCEEDED" } },
  });
  if (!output) throw new ApiError(404, "Transcript unavailable");
  return transcript.parse(await getJson(output.key));
});

app.get("/v1/projects/:project/jobs/:job/outputs/:id", async request => {
  const owner = await project(request);
  const { id, job } = parameters.required({ id: true, job: true }).parse(request.params);
  const output = await db.renderOutput.findFirst({
    where: { id, jobId: job, job: { projectId: owner.id, status: "SUCCEEDED" } },
  });
  if (!output) throw new ApiError(404, "Output unavailable");
  const { download } = z.object({ download: z.literal("1").optional() }).parse(request.query);
  return { url: await signedRead(output.key, 900, download ? output.name : undefined) };
});

app.post("/v1/projects/:project/jobs/:job/cancel", async request =>
  cancel((await project(request)).id, parameters.required({ job: true }).parse(request.params).job));

app.post("/v1/projects/:project/jobs/:job/retry", async request => {
  const owner = await project(request);
  const { job } = parameters.required({ job: true }).parse(request.params);
  return db.$transaction(async tx => {
    await jobLock(tx, job);
    const record = await tx.mediaJob.findFirst({ where: { id: job, projectId: owner.id } });
    if (!record) throw new ApiError(404, "Job unavailable");
    if (record.status !== "FAILED") throw new ApiError(409, "Only failed jobs can be retried");
    const updated = await tx.mediaJob.update({ where: { id: job }, data: {
      status: "QUEUED", finishedAt: null, availableAt: new Date(), maxAttempts: record.fence + 3,
    } });
    await dispatchEvent(tx, updated);
    return updated;
  });
});

const attempt = (request: FastifyRequest) => z.object({ id: UUID }).parse(request.params).id;
const fence = z.number().int().positive();
app.post("/internal/attempts/:id/claim", request => claim(attempt(request), request.headers.authorization));
app.post("/internal/attempts/:id/heartbeat", request =>
  heartbeat(attempt(request), request.headers.authorization, z.strictObject({ fence }).parse(request.body).fence));
app.post("/internal/attempts/:id/progress", request => {
  const body = z.strictObject({ fence, progress: z.number().int().min(0).max(99) }).parse(request.body);
  return heartbeat(attempt(request), request.headers.authorization, body.fence, body.progress);
});
app.post("/internal/attempts/:id/complete", request => {
  const body = z.strictObject({ fence, sizes: z.record(z.string().max(30), z.number().int().positive().max(2 ** 31 - 1)) }).parse(request.body);
  return settle(attempt(request), request.headers.authorization, body.fence, { sizes: body.sizes });
});
app.post("/internal/attempts/:id/fail", request => {
  const body = z.strictObject({ fence, code: z.enum(["PROCESSING_TIMEOUT", "PROCESSING_FAILED"]) }).parse(request.body);
  return settle(attempt(request), request.headers.authorization, body.fence, { code: body.code });
});

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4000) });
