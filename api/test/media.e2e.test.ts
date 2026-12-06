import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { transcript } from "../src/contracts.js";

const endpoint = process.env.CAPITE_E2E_API;
const fixture = process.env.CAPITE_E2E_HINDI_MP4;
const token = process.env.CAPITE_E2E_ACCESS_TOKEN;

test("Hindi speech → edited revision → ASS, SRT, VTT, TXT and MP4", {
  skip: !endpoint || !fixture || !token,
  timeout: 20 * 60 * 1000,
}, async () => {
  interface Output { id: string; name: string }
  interface Job { id: string; status: string; outputs: Output[] }

  async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(new URL(`/v1${path}`, endpoint), {
      method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(response.ok, true, `${method} ${path} returned HTTP ${response.status}`);
    return response.json();
  }
  const started = await api<{ id: string }>("/projects", "POST", { name: "Hindi end-to-end test" });
  const project = `/projects/${started.id}`;

  async function run(job: Record<string, unknown>) {
    const queued = await api<Job>(`${project}/jobs`, "POST", { ...job, requestKey: randomUUID() });
    for (let count = 0; count < 300; count++) {
      const current = await api<Job>(`${project}/jobs/${queued.id}`);
      if (current.status === "SUCCEEDED") return current;
      assert.ok(!["FAILED", "CANCELLED"].includes(current.status), `Job ${current.status}`);
      await delay(2000);
    }
    assert.fail("Job did not settle");
  }

  async function download(job: Job, name: string) {
    const output = job.outputs.find(item => item.name === name);
    assert.ok(output, `Missing ${name}`);
    const { url } = await api<{ url: string }>(`${project}/jobs/${job.id}/outputs/${output.id}`);
    const response = await fetch(url);
    assert.equal(response.ok, true);
    return response;
  }

  try {
    const media = await readFile(fixture!);
    const asset = await api<{ id: string; partBytes: number }>(`${project}/uploads`, "POST", {
      bytes: media.byteLength, contentType: "video/mp4",
    });
    const urls = await api<string[]>(`${project}/uploads/${asset.id}/parts`);
    for (const [index, url] of urls.entries()) {
      const body = new Uint8Array(media.subarray(index * asset.partBytes, (index + 1) * asset.partBytes));
      assert.equal((await fetch(url, { method: "PUT", body })).ok, true);
    }
    await api(`${project}/uploads/${asset.id}/complete`, "POST");

    const language = await run({ kind: "DETECT_LANGUAGE", assetId: asset.id });
    assert.equal((await (await download(language, "language.json")).json()).language, "hi");
    const translation = await run({ kind: "TRANSLATE", assetId: asset.id, settings: { sourceLanguage: "hi", outputLanguage: "en" } });
    const translated = transcript.parse(await (await download(translation, "transcript.json")).json());
    assert.equal(translated.language, "en");
    assert.equal(translated.sourceLanguage, "hi");
    assert.equal(translated.alignment, "segment");

    const recognition = await run({ kind: "TRANSCRIBE", assetId: asset.id, settings: { sourceLanguage: "hi" } });
    const draft = transcript.parse(await api(`${project}/jobs/${recognition.id}/transcript`));
    const first = draft.segments.find(item => item.words.length > 0);
    assert.ok(first);
    first.text = first.text.replace(first.words[0].word.trim(), "नमस्ते");
    first.words[0].word = "नमस्ते";

    const revision = await api<{ id: string }>(`${project}/revisions`, "POST", {
      assetId: asset.id, transcript: draft, settings: { captionStyle: "hormozi", captionPosition: 15 },
    });
    const roman = await run({ kind: "TRANSLITERATE", revisionId: revision.id });
    const transformed = transcript.parse(await (await download(roman, "transcript.json")).json());
    assert.equal(transformed.outputScript, "latin");
    assert.equal(transformed.alignment, "transformed-word");

    const render = await run({ kind: "RENDER", revisionId: revision.id });
    assert.match(await (await download(render, "subtitles.ass")).text(), /नमस्ते/);
    const video = new Uint8Array(await (await download(render, "video.mp4")).arrayBuffer());
    assert.equal(new TextDecoder().decode(video.slice(4, 8)), "ftyp");
    for (const format of ["srt", "vtt", "txt", "ass"]) {
      const exported = await run({ kind: "EXPORT_SUBTITLES", revisionId: revision.id, settings: { exportFormat: format } });
      assert.match(await (await download(exported, `subtitles.${format}`)).text(), /नमस्ते/);
    }
  } finally {
    await api(project, "DELETE");
  }
});
