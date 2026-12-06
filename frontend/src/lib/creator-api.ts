import { cookies } from "next/headers";
import type { CaptionJob, RerenderJobRequest, TranscriptData } from "~/types/caption";

export const creatorEnabled = Boolean(process.env.CREATOR_API_URL);
interface MediaJob {
  id: string;
  kind: string;
  status: string;
  settings: Partial<RerenderJobRequest>;
  outputs?: { id: string; name: string; bytes: number }[];
  revisionId?: string;
  progress?: number;
  attempts?: { errorCode?: string }[];
}
interface Project {
  id: string;
  name: string;
  createdAt: string;
  assets: { id: string; bytes: number }[];
  jobs: MediaJob[];
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = (await cookies()).get("__Host-capite-access")?.value;
  if (!token) throw new Error("Sign in to Creator Studio");
  const response = await fetch(new URL(`/v1${path}`, process.env.CREATOR_API_URL), {
    method, cache: "no-store", redirect: "error",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`Creator API request failed (${response.status})`);
  return response.json();
}

export function projectPath(id: string) {
  return `/projects/${encodeURIComponent(id)}`;
}

export const loadProject = (id: string) => api<Project>(projectPath(id));
export const loadProjects = () => api<Project[]>("/projects");

export async function toCaptionJob(project: Project, refresh: boolean): Promise<CaptionJob | null> {
  const latest = project.jobs[0];
  const asset = project.assets[0];
  if (!latest || !asset) return null;
  const job = refresh ? await api<MediaJob>(`${projectPath(project.id)}/jobs/${latest.id}`) : latest;
  const options = job.settings;
  const status = job.status === "SUCCEEDED" ? "completed"
    : ["FAILED", "CANCELLED"].includes(job.status) ? "failed"
      : job.status === "QUEUED" ? "pending" : "processing";
  return {
    id: project.id, backendJobId: job.id, originalFileName: project.name, displayName: null,
    fileSize: asset.bytes, durationSeconds: null, captionStyle: options.captionStyle ?? "hormozi",
    captionPosition: options.captionPosition ?? 10, customFont: options.customFont ?? null,
    fontWeight: options.fontWeight ?? null, weightTransition: options.weightTransition ?? null,
    fontStyle: options.fontStyle, textCasing: options.textCasing,
    primaryColor: options.primaryColor, highlightColor: options.highlightColor,
    outlineColor: options.outlineColor, backgroundColor: options.backgroundColor,
    status, progress: status === "completed" ? 100 : job.progress ?? 0,
    currentPhase: job.kind === "RENDER" ? "burning" : "transcribing",
    errorMessage: job.attempts?.[0]?.errorCode ?? null, language: null, processingTimeMs: null,
    outputFileSize: job.outputs?.find(output => output.name === "video.mp4")?.bytes ?? null,
    createdAt: project.createdAt, updatedAt: project.createdAt, creatorProject: true,
  };
}

export async function loadTranscript(id: string) {
  const project = await loadProject(id);
  const revision = project.jobs.find(job => job.revisionId && job.kind === "RENDER")?.revisionId;
  if (revision) return (await api<{ transcript: TranscriptData }>(`${projectPath(id)}/revisions/${revision}`)).transcript;
  const source = project.jobs.find(job => ["TRANSCRIBE", "RETRANSCRIBE"].includes(job.kind) && job.status === "SUCCEEDED");
  return source ? api<TranscriptData>(`${projectPath(id)}/jobs/${source.id}/transcript`) : null;
}

export async function enqueueRender(id: string, payload: RerenderJobRequest) {
  const project = await loadProject(id);
  const asset = project.assets[0];
  if (!asset) throw new Error("Project media unavailable");
  const { transcript, ...settings } = payload;
  const path = projectPath(id);
  const revision = await api<{ id: string }>(`${path}/revisions`, "POST", { assetId: asset.id, transcript, settings });
  await api(`${path}/jobs`, "POST", { kind: "RENDER", revisionId: revision.id, requestKey: revision.id });
}

export async function loadMedia(id: string) {
  const project = await loadProject(id);
  const path = projectPath(id);
  const asset = project.assets[0];
  const render = project.jobs.find(job => job.kind === "RENDER" && job.status === "SUCCEEDED");
  const signedOutput = async (name: string, download = false) => {
    const output = render?.outputs?.find(item => item.name === name);
    return render && output
      ? (await api<{ url: string }>(`${path}/jobs/${render.id}/outputs/${output.id}${download ? "?download=1" : ""}`)).url : null;
  };
  const [original, rendered, ass, download] = await Promise.all([
    asset ? api<{ url: string }>(`${path}/media/${asset.id}`) : null,
    signedOutput("video.mp4"), signedOutput("subtitles.ass"), signedOutput("video.mp4", true),
  ]);
  return { original: original?.url ?? null, rendered, ass, download };
}
