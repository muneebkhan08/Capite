import { createHmac, timingSafeEqual } from "node:crypto";
import { redis, env } from "./infrastructure.js";

const secret = env("EXECUTION_SIGNING_KEY");
if (Buffer.byteLength(secret) < 32) throw new Error("EXECUTION_SIGNING_KEY must be at least 32 bytes");

export function attemptToken(id: string, fence: number) {
  return createHmac("sha256", secret).update(`capite/media/v1/${id}/${fence}`).digest("base64url");
}

export function authorized(header: string | undefined, id: string, fence: number) {
  const expected = Buffer.from(`Bearer ${attemptToken(id, fence)}`);
  const actual = Buffer.from(header ?? "");
  return actual.length === expected.length && timingSafeEqual(expected, actual);
}

export const leaseKey = (id: string) => `capite:lease:${id}`;
export const cancelKey = (id: string) => `capite:cancel:${id}`;
export const leaseSeconds = 45;

export async function createLease(attempt: string, fence: number) {
  const replies = await redis.multi()
    .hset(leaseKey(attempt), { fence, status: "RUNNING", progress: 0, heartbeat: Date.now() })
    .expire(leaseKey(attempt), leaseSeconds)
    .exec();
  if (!replies || replies.some(([error]) => error)) throw new Error("Failed to initialize execution lease");
}

export async function renew(attempt: string, job: string, fence: number, progress?: number) {
  return Number(await redis.eval(`
    if redis.call('EXISTS', KEYS[2]) == 1 then return -1 end
    if redis.call('HGET', KEYS[1], 'fence') ~= ARGV[1] then return 0 end
    if ARGV[4] ~= '' then
      local previous = tonumber(redis.call('HGET', KEYS[1], 'progress'))
      if tonumber(ARGV[4]) > previous then redis.call('HSET', KEYS[1], 'progress', ARGV[4]) end
    end
    redis.call('HSET', KEYS[1], 'heartbeat', ARGV[2])
    redis.call('EXPIRE', KEYS[1], ARGV[3])
    return 1
  `, 2, leaseKey(attempt), cancelKey(job), fence, Date.now(), leaseSeconds, progress ?? ""));
}
