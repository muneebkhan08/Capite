import { GoogleAuth } from "google-auth-library";
import { env } from "./infrastructure.js";

export type Execution = { attemptId: string; token: string };
export interface ComputeProvider {
  launch(execution: Execution): Promise<{ executionId: string }>;
}

async function post(url: string, execution: Execution, headers: Record<string, string>) {
  if (new URL(url).protocol !== "https:") throw new Error("Remote provider endpoint requires HTTPS");
  const response = await fetch(url, {
    method: "POST", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(execution), redirect: "error", signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
  return response;
}

export const selfHostedQueue = "media.selfhosted";

export function compute(provider: string, enqueue: (execution: Execution) => Promise<void>): ComputeProvider {
  switch (provider) {
    case "rabbitmq": return { async launch(execution) {
      await enqueue(execution);
      return { executionId: execution.attemptId };
    } };
    case "cloudflare": return { async launch(execution) {
      const response = await fetch(env("CLOUDFLARE_EXECUTE_URL"), {
        method: "POST",
        headers: { authorization: `Bearer ${env("CLOUDFLARE_DISPATCH_TOKEN")}`, "content-type": "application/json" },
        body: JSON.stringify(execution), redirect: "error",
        signal: AbortSignal.timeout((Number(process.env.JOB_MAX_SECONDS ?? 1800) + 180) * 1000),
      });
      if (!response.ok || !response.body) throw new Error("Cloudflare startup failed");
      // Keep the Worker request live while the container runs. Recovery comes from the durable attempt.
      void response.body.pipeTo(new WritableStream()).catch(() => {});
      return { executionId: execution.attemptId };
    } };
    case "modal": return { async launch(execution) {
      const response = await post(env("MODAL_EXECUTE_URL"), execution, {
        "Modal-Key": env("MODAL_PROXY_KEY"), "Modal-Secret": env("MODAL_PROXY_SECRET"),
      });
      const body = await response.json() as { id?: string };
      if (!body.id) throw new Error("Missing Modal function call ID");
      return { executionId: body.id };
    } };
    case "cloud-run": return { async launch(execution) {
      const job = env("CLOUD_RUN_JOB");
      if (!/^projects\/[\w-]+\/locations\/[\w-]+\/jobs\/[\w-]+$/.test(job)) throw new Error("Invalid Cloud Run Job path");
      const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
      const client = await auth.getClient();
      const result = await client.request<{ name: string }>({
        url: `https://run.googleapis.com/v2/${job}:run`, method: "POST", timeout: 30000,
        data: { overrides: { taskCount: 1, containerOverrides: [{
          name: env("CLOUD_RUN_CONTAINER"),
          env: [{ name: "MEDIA_EXECUTION", value: JSON.stringify(execution) }],
        }] } },
      });
      if (!result.data.name) throw new Error("Missing Cloud Run operation name");
      return { executionId: result.data.name };
    } };
    default: throw new Error("Unknown compute provider");
  }
}
