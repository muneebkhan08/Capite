import { DurableObject } from "cloudflare:workers";

interface Env {
  MEDIA: DurableObjectNamespace<MediaContainer>;
  CLOUDFLARE_DISPATCH_TOKEN: string;
  WORKER_INTERNAL_TOKEN: string;
  CONTROL_PLANE_URL: string;
  ARTIFACT_HOST: string;
  JOB_MAX_SECONDS: string;
}

export class MediaContainer extends DurableObject<Env> {
  async fetch(request: Request) {
    const container = this.ctx.container;
    if (!container) return new Response(null, { status: 503 });
    const reserved = await this.ctx.storage.transaction(async tx => {
      if (await tx.get("started")) return false;
      await tx.put("started", true);
      return true;
    });
    if (!reserved) return new Response(null, { status: 409 });

    try {
      container.start({
        image: container.images.worker,
        instance: "standard-3",
        enableInternet: true,
        env: {
          WORKER_MODE: "http",
          CONTROL_PLANE_URL: this.env.CONTROL_PLANE_URL,
          ARTIFACT_HOST: this.env.ARTIFACT_HOST,
          JOB_MAX_SECONDS: this.env.JOB_MAX_SECONDS,
          WORKER_INTERNAL_TOKEN: this.env.WORKER_INTERNAL_TOKEN,
        },
      });
      await container.setInactivityTimeout((Number(this.env.JOB_MAX_SECONDS) + 300) * 1000);
      const port = container.getTcpPort(8080);
      for (let retry = 0; retry < 90; retry++) {
        const health = await port.fetch("http://container/health", {
          signal: AbortSignal.timeout(1000),
        }).catch(() => null);
        if (health?.ok) {
          await health.body?.cancel();
          const result = await port.fetch(new Request("http://container/internal/execute", request));
          await result.arrayBuffer();
          return new Response(null, { status: result.status });
        }
        await health?.body?.cancel();
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      return new Response(null, { status: 504 });
    } finally {
      await container.destroy().catch(() => {});
    }
  }
}

function matches(actual: string, expected: string) {
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env) {
    if (request.method !== "POST" || new URL(request.url).pathname !== "/execute") return new Response(null, { status: 404 });
    if (!env.CLOUDFLARE_DISPATCH_TOKEN || !matches(request.headers.get("Authorization") ?? "", `Bearer ${env.CLOUDFLARE_DISPATCH_TOKEN}`)) {
      return new Response(null, { status: 401 });
    }
    const length = Number(request.headers.get("Content-Length"));
    if (!Number.isInteger(length) || length < 1 || length > 8192) return new Response(null, { status: 413 });
    const execution = await request.json<{ attemptId: string; token: string }>().catch(() => null);
    if (!execution || typeof execution.attemptId !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(execution.attemptId) ||
      typeof execution.token !== "string" || execution.token.length > 4096) {
      return new Response(null, { status: 400 });
    }
    const container = env.MEDIA.getByName(execution.attemptId);
    const encoder = new TextEncoder();
    let disconnected = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(": starting\n\n"));
        const ping = setInterval(() => {
          if (!disconnected) controller.enqueue(encoder.encode(": active\n\n"));
        }, 10000);
        try {
          const result = await container.fetch(new Request("http://container/internal/execute", {
            method: "POST",
            headers: { Authorization: `Bearer ${env.WORKER_INTERNAL_TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify(execution),
          }));
          await result.arrayBuffer();
        } catch {
          // The controller reconciles a missing claim or heartbeat.
        } finally {
          clearInterval(ping);
          if (!disconnected) controller.close();
        }
      },
      cancel() { disconnected = true; },
    });
    return new Response(stream, { status: 202, headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
  },
} satisfies ExportedHandler<Env>;
