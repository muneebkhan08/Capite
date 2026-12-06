import assert from "node:assert/strict";
import test from "node:test";

test("durable attempt reservation, duplicate claim, lease expiry and retry fencing", {
  skip: process.env.CAPITE_TEST_DATABASE !== "1",
}, async () => {
  const { db, redis } = await import("../src/infrastructure.js");
  const { claim, heartbeat, reconcile, reserve, settle, cancel } = await import("../src/jobs.js");
  const { attemptToken, leaseKey } = await import("../src/leases.js");
  const organization = await db.organization.create({ data: {} });
  const project = await db.project.create({ data: { name: "Recovery fixture", organizationId: organization.id } });
  const asset = await db.mediaAsset.create({
    data: { projectId: project.id, key: `fixture/${project.id}`, contentType: "video/mp4", bytes: 1, ready: true },
  });
  const job = await db.mediaJob.create({
    data: { projectId: project.id, assetId: asset.id, kind: "TRANSCRIBE", provider: "rabbitmq", settings: {}, requestKey: "fixture" },
  });
  try {
    const reservations = await Promise.all([reserve(job.id, 0), reserve(job.id, 0)]);
    assert.equal(reservations.filter(Boolean).length, 1);
    const { attempt: first } = reservations.find(reservation => reservation !== null)!;
    const header = `Bearer ${attemptToken(first.id, first.fence)}`;

    // A container can claim after the dispatcher loses the provider response.
    assert.equal(first.providerExecutionId, null);
    await assert.rejects(claim(first.id, "Bearer invalid"), { statusCode: 401 });
    const manifest = await claim(first.id, header);
    assert.equal(manifest.attemptId, first.id);
    assert.deepEqual(Object.keys(manifest.outputs), ["transcript.json"]);
    await assert.rejects(claim(first.id, header), { statusCode: 409 });
    assert.deepEqual(await heartbeat(first.id, header, first.fence, 40), { cancelled: false });
    await heartbeat(first.id, header, first.fence, 10);
    assert.equal(await redis.hget(leaseKey(first.id), "progress"), "40");

    await redis.del(leaseKey(first.id));
    await reconcile();
    assert.equal((await db.mediaJobAttempt.findUniqueOrThrow({ where: { id: first.id } })).status, "EXPIRED");
    assert.equal(await reserve(job.id, 1), null, "backoff must elapse before retry");
    await db.mediaJob.update({ where: { id: job.id }, data: { availableAt: new Date(0) } });
    const next = await reserve(job.id, 1);
    assert.ok(next);
    const second = next.attempt;
    assert.equal(second.fence, 2);
    const nextHeader = `Bearer ${attemptToken(second.id, second.fence)}`;
    await claim(second.id, nextHeader);
    await assert.rejects(heartbeat(first.id, header, first.fence), { statusCode: 409 });
    await assert.rejects(settle(first.id, header, first.fence, { code: "PROCESSING_FAILED" }), { statusCode: 409 });
    await cancel(project.id, job.id);
    await assert.rejects(settle(second.id, nextHeader, second.fence, { code: "PROCESSING_FAILED" }), { statusCode: 409 });
    assert.equal((await db.mediaJob.findUniqueOrThrow({ where: { id: job.id } })).status, "CANCELLED");
  } finally {
    await db.mediaJobAttempt.deleteMany({ where: { jobId: job.id } });
    await db.outboxEvent.deleteMany({ where: { payload: { path: ["jobId"], equals: job.id } } });
    await db.mediaJob.delete({ where: { id: job.id } });
    await db.mediaAsset.delete({ where: { id: asset.id } });
    await db.project.delete({ where: { id: project.id } });
    await db.organization.delete({ where: { id: organization.id } });
    await db.$disconnect();
    redis.disconnect();
  }
});
