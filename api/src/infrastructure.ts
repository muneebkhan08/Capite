import { PrismaClient } from "./generated/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { Redis } from "ioredis";
import {
  S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand,
  CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand, ListPartsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Required setting missing: ${name}`);
  return value;
}

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: env("DATABASE_URL") }) });
export const redis = new Redis(env("REDIS_URL"), { maxRetriesPerRequest: 1 });
export const bucket = env("R2_BUCKET");
const s3 = new S3Client({
  endpoint: env("R2_ENDPOINT"), region: "auto", forcePathStyle: true,
  credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
  requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
});
const object = (key: string) => ({ Bucket: bucket, Key: key });
export const prefix = (org: string, project: string) => `orgs/${org}/projects/${project}`;
export const signedRead = (key: string, expiresIn = 900, downloadName?: string) =>
  getSignedUrl(s3, new GetObjectCommand({
    ...object(key),
    ResponseContentDisposition: downloadName ? `attachment; filename="${downloadName}"` : undefined,
  }), { expiresIn });
export const signedWrite = (key: string, expiresIn: number) =>
  getSignedUrl(s3, new PutObjectCommand({ ...object(key), IfNoneMatch: "*" }), {
    expiresIn, signableHeaders: new Set(["if-none-match"]),
  });
export const head = (key: string) => s3.send(new HeadObjectCommand(object(key)));
export const putJson = (key: string, value: unknown) =>
  s3.send(new PutObjectCommand({
    ...object(key), IfNoneMatch: "*", ContentType: "application/json", Body: JSON.stringify(value),
  }));
export async function getJson(key: string) {
  const value = await s3.send(new GetObjectCommand(object(key)));
  if (!value.Body || !value.ContentLength || value.ContentLength > 20 * 1024 ** 2) {
    value.Body?.transformToWebStream().cancel().catch(() => {});
    throw new Error("Invalid JSON artifact");
  }
  return JSON.parse(await value.Body.transformToString());
}

export const partBytes = 8 * 1024 ** 2;
export const createUpload = (key: string, contentType: string) =>
  s3.send(new CreateMultipartUploadCommand({ ...object(key), ContentType: contentType }));
export const signPart = (key: string, UploadId: string, PartNumber: number, ContentLength: number) =>
  getSignedUrl(s3, new UploadPartCommand({ ...object(key), UploadId, PartNumber, ContentLength }), {
    expiresIn: 900, signableHeaders: new Set(["content-length"]),
  });
export const listParts = (key: string, UploadId: string) =>
  s3.send(new ListPartsCommand({ ...object(key), UploadId }));
export const completeUpload = (key: string, UploadId: string,
  Parts: { PartNumber: number; ETag: string }[]) =>
  s3.send(new CompleteMultipartUploadCommand({ ...object(key), UploadId, MultipartUpload: { Parts } }));
export const abortUpload = (key: string, UploadId: string) =>
  s3.send(new AbortMultipartUploadCommand({ ...object(key), UploadId }));
