import { Prisma, type MediaJob } from "./generated/client.js";
import { z } from "zod";
import { db, head, prefix, redis, signedRead, signedWrite } from "./infrastructure.js";
import { authorized, cancelKey, createLease, leaseKey, renew } from "./leases.js";
import { outputNames, settings, UUID } from "./contracts.js";

export class ApiError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}

export const dispatchTopic = "media.dispatch";
export const resultTopic = "media.result";
export const failedTopic = "media.failed";
const live = ["STARTING", "RUNNING"] as const;
const jobSeconds = Number(process.env.JOB_MAX_SECONDS ?? 1800);
const startupSeconds = Number(process.env.STARTUP_MAX_SECONDS ?? 180);

export async function jobLock(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "MediaJob" WHERE id = ${id}::uuid FOR UPDATE`;
}

export async function dispatchEvent(tx: Prisma.TransactionClient, job: MediaJob) {
  await tx.outboxEvent.create({
    data: { topic: dispatchTopic, payload: { jobId: job.id, generation: job.fence }, availableAt: job.availableAt },
  });
}

export async function reserve(id: string, generation: number) {
  return db.$transaction(async tx => {
    // Serialize the capacity check across all dispatcher replicas.
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(93746014)) AS guard`;
    await jobLock(tx, id);
    const job = await tx.mediaJob.findUnique({ where: { id }, include: { project: true } });
    if (!job || job.status !== "QUEUED" || job.fence !== generation || job.availableAt.getTime() > Date.now()) return null;
    const active = { in: [...live] };
    const tenant = await tx.mediaJobAttempt.count({
      where: { status: active, job: { project: { organizationId: job.project.organizationId } } },
    });
    const provider = await tx.mediaJobAttempt.count({
      where: { status: active, job: { provider: job.provider } },
    });
    if (tenant >= Number(process.env.TENANT_CONCURRENCY ?? 2)
      || provider >= Number(process.env[`PROVIDER_CONCURRENCY_${job.provider.toUpperCase().replace("-", "_")}`]
        ?? process.env.PROVIDER_CONCURRENCY ?? 8)) {
      const deferred = await tx.mediaJob.update({
        where: { id }, data: { availableAt: new Date(Date.now() + 10000) },
      });
      await dispatchEvent(tx, deferred);
      return null;
    }
    const fence = job.fence + 1;
    await tx.mediaJob.update({ where: { id }, data: { fence, status: "DISPATCHING" } });
    const attempt = await tx.mediaJobAttempt.create({
      data: { jobId: id, fence, deadline: new Date(Date.now() + startupSeconds * 1000) },
    });
    return { attempt, provider: job.provider };
  });
}

async function owned(tx: Prisma.TransactionClient, id: string, header: string | undefined) {
  const initial = await tx.mediaJobAttempt.findUnique({ where: { id }, select: { jobId: true } });
  if (!initial) throw new ApiError(404, "Unknown attempt");
  await jobLock(tx, initial.jobId);
  const attempt = await tx.mediaJobAttempt.findUniqueOrThrow({
    where: { id }, include: { job: { include: { project: true, asset: true, revision: true } } },
  });
  if (!authorized(header, id, attempt.fence)) throw new ApiError(401, "Invalid execution credential");
  if (attempt.job.fence !== attempt.fence || !live.some(status => status === attempt.status)
    || attempt.deadline.getTime() <= Date.now()) throw new ApiError(409, "Attempt inactive");
  return attempt;
}

const outputKey = (job: MediaJob, org: string, attempt: string, name: string) =>
  `${prefix(org, job.projectId)}/jobs/${job.id}/attempts/${attempt}/${name}`;

export async function claim(id: string, header: string | undefined) {
  return db.$transaction(async tx => {
    const attempt = await owned(tx, id, header);
    const job = attempt.job;
    if (attempt.status !== "STARTING" || job.status !== "DISPATCHING") {
      throw new ApiError(409, "Attempt already claimed");
    }
    const options = settings.parse(job.settings);
    const inputs: Record<string, string> = {};
    if (job.asset && job.kind !== "TRANSLITERATE" &&
      (job.kind !== "EXPORT_SUBTITLES" || options.exportFormat === "ass")) {
      inputs.media = await signedRead(job.asset.key, jobSeconds);
    }
    if (job.revision && ["RENDER", "PREVIEW_RENDER", "EXPORT_SUBTITLES", "TRANSLITERATE"].includes(job.kind)) {
      inputs.transcript = await signedRead(job.revision.transcriptKey, jobSeconds);
    }
    const outputs = Object.fromEntries(await Promise.all(outputNames(job.kind, options.exportFormat).map(async name =>
      [name, await signedWrite(outputKey(job, job.project.organizationId, id, name), jobSeconds)])));
    await createLease(id, attempt.fence);
    await tx.mediaJobAttempt.update({
      where: { id }, data: { status: "RUNNING", startedAt: new Date(), deadline: new Date(Date.now() + jobSeconds * 1000) },
    });
    await tx.mediaJob.update({ where: { id: job.id }, data: { status: "RUNNING" } });
    return {
      jobId: job.id, attemptId: id, fence: attempt.fence, kind: job.kind,
      revisionId: job.revisionId, inputs, outputs, settings: options,
    };
  });
}

export async function heartbeat(id: string, header: string | undefined, fence: number, progress?: number) {
  const attempt = await db.mediaJobAttempt.findUnique({ where: { id }, include: { job: true } });
  if (!attempt || !authorized(header, id, attempt.fence)) throw new ApiError(401, "Invalid execution credential");
  if (attempt.fence !== fence || attempt.job.fence !== fence || attempt.status !== "RUNNING"
    || attempt.deadline.getTime() <= Date.now()) throw new ApiError(409, "Attempt inactive");
  if (attempt.job.status === "CANCELLED") return { cancelled: true };
  const renewed = await renew(id, attempt.jobId, fence, progress);
  if (renewed === 0) throw new ApiError(409, "Lease expired");
  return { cancelled: renewed === -1 };
}

export async function failAttempt(tx: Prisma.TransactionClient, job: MediaJob, id: string, code: string, expired = false) {
  await tx.mediaJobAttempt.update({
    where: { id }, data: { status: expired ? "EXPIRED" : "FAILED", errorCode: code, finishedAt: new Date() },
  });
  const retry = job.fence < job.maxAttempts;
  const updated = await tx.mediaJob.update({
    where: { id: job.id }, data: {
      status: retry ? "QUEUED" : "FAILED",
      availableAt: new Date(Date.now() + Math.min(300000, 5000 * 2 ** (job.fence - 1))),
      finishedAt: retry ? null : new Date(),
    },
  });
  if (retry) await dispatchEvent(tx, updated);
  else await tx.outboxEvent.createMany({ data: [
    { topic: resultTopic, payload: { jobId: job.id, status: "FAILED" } },
    { topic: failedTopic, payload: { jobId: job.id, attemptId: id, code } },
  ] });
}

export async function settle(id: string, header: string | undefined, fence: number,
  result: { sizes: Record<string, number> } | { code: string }) {
  const snapshot = await db.mediaJobAttempt.findUnique({
    where: { id }, include: { job: { include: { project: true } } },
  });
  if (!snapshot || !authorized(header, id, snapshot.fence)) throw new ApiError(401, "Invalid execution credential");
  if (snapshot.fence !== fence) throw new ApiError(409, "Fence mismatch");
  if (("sizes" in result && snapshot.status === "SUCCEEDED") ||
      ("code" in result && snapshot.status === "FAILED")) return { accepted: true };
  const outputs: Prisma.RenderOutputCreateManyInput[] = [];
  if ("sizes" in result) {
    const job = snapshot.job;
    const names = outputNames(job.kind, settings.parse(job.settings).exportFormat);
    if (Object.keys(result.sizes).length !== names.length || names.some(name => !result.sizes[name])) {
      throw new ApiError(400, "Unexpected outputs");
    }
    for (const name of names) {
      const key = outputKey(job, job.project.organizationId, id, name);
      if ((await head(key)).ContentLength !== result.sizes[name]) throw new ApiError(409, "Output size mismatch");
      outputs.push({ jobId: job.id, attemptId: id, name, key, bytes: result.sizes[name] });
    }
  }
  return db.$transaction(async tx => {
    const attempt = await owned(tx, id, header);
    if (attempt.status !== "RUNNING" || attempt.fence !== fence ||
      (await redis.hget(leaseKey(id), "fence")) !== String(fence)) throw new ApiError(409, "Lease expired");
    if ("code" in result) await failAttempt(tx, attempt.job, id, result.code);
    else {
      await tx.renderOutput.createMany({ data: outputs });
      await tx.mediaJobAttempt.update({ where: { id }, data: { status: "SUCCEEDED", finishedAt: new Date() } });
      await tx.mediaJob.update({ where: { id: attempt.jobId }, data: { status: "SUCCEEDED", finishedAt: new Date() } });
      await tx.outboxEvent.create({ data: {
        topic: resultTopic, payload: { jobId: attempt.jobId, status: "SUCCEEDED" },
      } });
    }
    return { accepted: true };
  });
}

export async function cancel(projectId: string, jobId: string) {
  const result = await db.$transaction(async tx => {
    await jobLock(tx, jobId);
    const job = await tx.mediaJob.findFirst({ where: { projectId, id: jobId } });
    if (!job) throw new ApiError(404, "Job unavailable");
    if (!["QUEUED", "DISPATCHING", "RUNNING"].includes(job.status)) return job;
    await tx.mediaJobAttempt.updateMany({
      where: { jobId, status: { in: [...live] } }, data: { status: "CANCELLED", finishedAt: new Date() },
    });
    await tx.outboxEvent.create({ data: { topic: resultTopic, payload: { jobId, status: "CANCELLED" } } });
    return tx.mediaJob.update({ where: { id: jobId }, data: { status: "CANCELLED", finishedAt: new Date() } });
  });
  if (result.status === "CANCELLED") await redis.set(cancelKey(jobId), "1", "EX", jobSeconds).catch(() => {});
  return result;
}

export async function reconcile() {
  const candidates = await db.mediaJobAttempt.findMany({
    where: { OR: [{ status: "STARTING", deadline: { lte: new Date() } }, { status: "RUNNING" }] },
    take: 200, orderBy: { deadline: "asc" }, select: { id: true, jobId: true },
  });
  for (const candidate of candidates) {
    await db.$transaction(async tx => {
      await jobLock(tx, candidate.jobId);
      const attempt = await tx.mediaJobAttempt.findUniqueOrThrow({ where: { id: candidate.id }, include: { job: true } });
      if (!live.some(status => status === attempt.status) || attempt.fence !== attempt.job.fence) return;
      const deadlinePassed = attempt.deadline.getTime() <= Date.now();
      if (deadlinePassed || (attempt.status === "RUNNING" && !await redis.exists(leaseKey(attempt.id)))) {
        await failAttempt(tx, attempt.job, attempt.id, attempt.status === "STARTING" ? "STARTUP_EXPIRED" : "LEASE_EXPIRED", true);
      }
    });
  }
}

export const eventEnvelope = z.strictObject({ id: UUID, topic: z.string(), payload: z.unknown() });
