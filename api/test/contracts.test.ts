import assert from "node:assert/strict";
import test from "node:test";
import { outputNames, requiresRevision, settings, submit, transcript } from "../src/contracts.js";

test("a render references a revision and uses only server-selected output names", () => {
  assert.equal(requiresRevision("RENDER"), true);
  assert.equal(requiresRevision("TRANSCRIBE"), false);
  assert.deepEqual(outputNames("RENDER"), ["video.mp4", "subtitles.ass"]);
  assert.equal(submit.safeParse({ kind: "RENDER", requestKey: "request", remoteUrl: "https://example.com" }).success, false);
});

test("caption settings match Studio controls and reject renderer arguments", () => {
  assert.equal(settings.safeParse({ fontWeight: "extra-bold", fontStyle: "default", sourceLanguage: "hi" }).success, true);
  assert.equal(settings.safeParse({ ffmpeg: ["-i", "/etc/passwd"] }).success, false);
});

test("edited segments retain timing and reject reversed word intervals", () => {
  const hindi = { language: "hi", segments: [
    { start: 0, end: 2, text: "नमस्ते", words: [{ start: 0, end: 2, word: "नमस्ते" }] },
  ] };
  assert.equal(transcript.safeParse(hindi).success, true);
  hindi.segments[0].words[0].start = 3;
  assert.equal(transcript.safeParse(hindi).success, false);
});
