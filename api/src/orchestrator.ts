import { randomUUID } from "node:crypto";
import amqp, { type ConfirmChannel, type ConsumeMessage } from "amqplib";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { UUID } from "./contracts.js";
import { db, env, redis } from "./infrastructure.js";
import { dispatchTopic, eventEnvelope, failedTopic, reconcile, reserve, resultTopic } from "./jobs.js";
import { attemptToken } from "./leases.js";
import { compute, selfHostedQueue } from "./providers.js";

const exchange = "capite.media";
const deadExchange = "capite.media.dead";
const queues = [dispatchTopic, resultTopic, failedTopic, selfHostedQueue];
const broker = await amqp.connect(env("AMQP_URL"));
const send = await broker.createConfirmChannel();
const receive = await broker.createChannel();

await send.assertExchange(exchange, "direct", { durable: true });
await send.assertExchange(deadExchange, "direct", { durable: true });
for (const queue of queues) {
  await send.assertQueue(queue, { durable: true, deadLetterExchange: deadExchange });
  await send.bindQueue(queue, exchange, queue);
  await send.assertQueue(`${queue}.dead`, { durable: true });
  await send.bindQueue(`${queue}.dead`, deadExchange, queue);
}

const unroutable = new Set<string>();
send.on("return", message => { unroutable.add(message.properties.correlationId); });

function publish(channel: ConfirmChannel, topic: string, message: unknown, id: string) {
  const correlationId = randomUUID();
  return new Promise<void>((resolve, reject) => {
    channel.publish(exchange, topic, Buffer.from(JSON.stringify(message)), {
      persistent: true, mandatory: true, contentType: "application/json", messageId: id, correlationId,
    }, error => {
      const returned = unroutable.delete(correlationId);
      if (error || returned) reject(error ?? new Error("Unroutable media event"));
      else resolve();
    });
  });
}

async function outbox() {
  await db.$transaction(async tx => {
    const rows = await tx.$queryRaw<Array<{ id: string; topic: string; payload: unknown }>>`
      SELECT id, topic, payload FROM "OutboxEvent"
      WHERE "publishedAt" IS NULL AND "availableAt" <= now()
      ORDER BY "availableAt" LIMIT 20 FOR UPDATE SKIP LOCKED
    `;
    for (const row of rows) {
      await publish(send, row.topic, row, row.id);
      await tx.outboxEvent.update({ where: { id: row.id }, data: { publishedAt: new Date() } });
    }
  }, { timeout: 15000 });
}

function receiveEvent(topic: string, handler: (event: z.infer<typeof eventEnvelope>) => Promise<void>) {
  return receive.consume(topic, (message: ConsumeMessage | null) => {
    if (!message) return;
    void (async () => {
      try {
        const event = eventEnvelope.parse(JSON.parse(message.content.toString()));
        if (event.topic !== topic) throw new Error("Wrong event topic");
        await handler(event);
        receive.ack(message);
      } catch (error) {
        if (error instanceof z.ZodError || error instanceof SyntaxError) {
          receive.nack(message, false, false);
        } else {
          await delay(2000);
          if (!stopping) receive.nack(message, false, true);
        }
      }
    })();
  }, { noAck: false });
}

let stopping = false;
await receive.prefetch(10);
await receiveEvent(dispatchTopic, async event => {
  const data = z.strictObject({ jobId: UUID, generation: z.number().int().nonnegative() }).parse(event.payload);
  const reservation = await reserve(data.jobId, data.generation);
  if (!reservation) return;
  const { attempt, provider } = reservation;
  try {
    const adapter = compute(provider, execution => publish(send, selfHostedQueue, execution, execution.attemptId));
    const handoff = await adapter.launch({ attemptId: attempt.id, token: attemptToken(attempt.id, attempt.fence) });
    await db.mediaJobAttempt.update({
      where: { id: attempt.id }, data: { providerExecutionId: handoff.executionId },
    });
  } catch {
    // Acceptance is ambiguous until claim or startup expiry. The reserved row is already durable.
    console.warn("Provider handoff uncertain", attempt.id);
  }
});

await receiveEvent(resultTopic, async event => {
  const payload = z.strictObject({ jobId: UUID, status: z.enum(["SUCCEEDED", "FAILED", "CANCELLED"]) }).parse(event.payload);
  await db.$transaction(async tx => {
    const processed = await tx.processedEvent.createMany({
      data: [{ id: event.id, topic: event.topic }], skipDuplicates: true,
    });
    if (!processed.count || payload.status !== "SUCCEEDED") return;
    const job = await tx.mediaJob.findUnique({
      where: { id: payload.jobId },
      include: { project: true, outputs: true, attempts: { where: { status: "SUCCEEDED" }, take: 1 } },
    });
    const attempt = job?.attempts[0];
    if (!job || !attempt?.startedAt || !attempt.finishedAt || job.status !== "SUCCEEDED") throw new z.ZodError([]);
    await tx.usageRecord.createMany({ data: [{
      jobId: job.id, organizationId: job.project.organizationId,
      computeMillis: Math.max(0, attempt.finishedAt.getTime() - attempt.startedAt.getTime()),
      outputBytes: job.outputs.reduce((total, output) => total + BigInt(output.bytes), 0n),
    }], skipDuplicates: true });
  });
});

for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => { stopping = true; });
broker.on("error", () => { stopping = true; process.exitCode = 1; });
broker.on("close", () => { stopping = true; process.exitCode = 1; });
let nextReconcile = 0;
while (!stopping) {
  try {
    await outbox();
    if (Date.now() >= nextReconcile) {
      await reconcile();
      nextReconcile = Date.now() + 5000;
    }
  } catch {
    console.warn("Orchestration cycle failed");
  }
  await delay(1000);
}
await broker.close().catch(() => {});
await db.$disconnect();
redis.disconnect();
