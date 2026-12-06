import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

test("confirmed dispatch and replay-safe usage events with a live broker", {
  skip: process.env.CAPITE_TEST_BROKER !== "1",
  timeout: 45000,
}, async () => {
  const { db, redis, env } = await import("../src/infrastructure.js");
  const { dispatchEvent, resultTopic } = await import("../src/jobs.js");
  const { default: amqp } = await import("amqplib");
  const broker = await amqp.connect(env("AMQP_URL"));
  const channel = await broker.createConfirmChannel();
  const orchestrator = spawn("node", ["--import", "tsx", "src/orchestrator.ts"], { stdio: "ignore" });
  const organization = await db.organization.create({ data: {} });
  const project = await db.project.create({ data: { organizationId: organization.id, name: "Broker fixture" } });
  const job = await db.$transaction(async tx => {
    const record = await tx.mediaJob.create({
      data: { projectId: project.id, kind: "EXTRACT_METADATA", settings: {}, provider: "rabbitmq", requestKey: "test" },
    });
    await dispatchEvent(tx, record);
    return record;
  });

  async function until<T>(fn: () => Promise<T | null | false>): Promise<T> {
    for (let retry = 0; retry < 60; retry++) {
      const result = await fn();
      if (result) return result;
      await delay(250);
    }
    assert.fail("Orchestrator did not publish or settle the fixture");
  }

  try {
    const active = await until(async () => db.mediaJobAttempt.findFirst({
      where: { jobId: job.id, providerExecutionId: { not: null } },
    }));
    const message = await channel.get("media.selfhosted", { noAck: false });
    assert.ok(message);
    const envelope = JSON.parse(message.content.toString());
    assert.equal(envelope.attemptId, active.id);
    assert.deepEqual(Object.keys(envelope).sort(), ["attemptId", "token"]);
    channel.ack(message);
    assert.equal(await db.mediaJobAttempt.count({ where: { jobId: job.id } }), 1);

    const result = await db.$transaction(async tx => {
      await tx.mediaJobAttempt.update({ where: { id: active.id }, data: {
        status: "SUCCEEDED", startedAt: new Date(Date.now() - 500), finishedAt: new Date(),
      } });
      await tx.mediaJob.update({ where: { id: job.id }, data: { status: "SUCCEEDED", finishedAt: new Date() } });
      return tx.outboxEvent.create({ data: { topic: resultTopic, payload: { jobId: job.id, status: "SUCCEEDED" } } });
    });
    await until(async () => db.usageRecord.findUnique({ where: { jobId: job.id } }));
    channel.publish("capite.media", resultTopic, Buffer.from(JSON.stringify({ id: result.id, topic: result.topic, payload: result.payload })), { persistent: true });
    await channel.waitForConfirms();
    await delay(500);
    assert.equal(await db.processedEvent.count({ where: { id: result.id } }), 1);
    assert.equal(await db.usageRecord.count({ where: { jobId: job.id } }), 1);
  } finally {
    orchestrator.kill();
    await broker.close();
    const events = await db.outboxEvent.findMany({ where: { payload: { path: ["jobId"], equals: job.id } } });
    await db.processedEvent.deleteMany({ where: { id: { in: events.map(event => event.id) } } });
    await db.outboxEvent.deleteMany({ where: { id: { in: events.map(event => event.id) } } });
    await db.usageRecord.deleteMany({ where: { jobId: job.id } });
    await db.mediaJobAttempt.deleteMany({ where: { jobId: job.id } });
    await db.mediaJob.delete({ where: { id: job.id } });
    await db.project.delete({ where: { id: project.id } });
    await db.organization.delete({ where: { id: organization.id } });
    await db.$disconnect();
    redis.disconnect();
  }
});
