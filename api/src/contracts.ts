import { z } from "zod";

export const kind = z.enum([
  "DETECT_LANGUAGE", "TRANSCRIBE", "RETRANSCRIBE", "TRANSLITERATE", "TRANSLATE",
  "RENDER", "PREVIEW_RENDER", "EXPORT_SUBTITLES", "GENERATE_THUMBNAIL",
  "GENERATE_PROXY", "EXTRACT_METADATA",
]);
const language = z.string().regex(/^[a-z]{2,3}$/);
const color = z.string().regex(/^(#[0-9a-fA-F]{6}|none)$/);
export const settings = z.strictObject({
  sourceLanguage: language.nullish(), outputLanguage: language.nullish(),
  outputScript: z.enum(["native", "latin"]).optional(), vad: z.boolean().optional(),
  captionStyle: z.string().regex(/^[a-z0-9_-]+$/).max(64).optional(),
  captionPosition: z.number().int().min(5).max(50).optional(),
  customFont: z.string().regex(/^[\p{L}\p{N}_ .-]+$/u).max(80).nullish(),
  fontWeight: z.enum(["default", "light", "regular", "medium", "bold", "extra-bold"]).nullish(),
  weightTransition: z.enum(["none", "light-to-bold", "bold-to-light"]).optional(),
  fontStyle: z.enum(["default", "normal", "italic"]).nullish(),
  textCasing: z.enum(["default", "uppercase", "title", "original"]).nullish(),
  primaryColor: color.nullish(), highlightColor: color.nullish(),
  outlineColor: color.nullish(), backgroundColor: color.nullish(),
  exportFormat: z.enum(["ass", "srt", "vtt", "txt"]).optional(),
});
const time = z.number().finite().min(0).max(1800);
export const transcript = z.strictObject({
  language, sourceLanguage: language.nullish(), outputLanguage: language.nullish(),
  outputScript: z.enum(["native", "latin"]).optional(),
  languageConfidence: z.number().min(0).max(1).nullish(),
  alignment: z.enum(["word", "transformed-word", "segment"]).optional(),
  segments: z.array(z.strictObject({
    id: z.string().max(100).nullish(), text: z.string().max(32768),
    start: time, end: time, words: z.array(z.strictObject({
      word: z.string().max(2048), start: time, end: time,
    }).refine(word => word.start <= word.end)).max(20000),
  }).refine(segment => segment.start <= segment.end)).max(20000),
});

export const UUID = z.uuid();
export const providers = z.enum(["cloudflare", "cloud-run", "modal", "rabbitmq"]);
export const submit = z.strictObject({
  kind, assetId: UUID.optional(), revisionId: UUID.optional(),
  settings: settings.optional(), requestKey: z.string().min(1).max(128),
});
export const requiresRevision = (kind: string) =>
  ["RENDER", "PREVIEW_RENDER", "EXPORT_SUBTITLES", "TRANSLITERATE"].includes(kind);

export function outputNames(jobKind: string, format = "srt"): string[] {
  switch (jobKind) {
    case "RENDER":
    case "PREVIEW_RENDER": return ["video.mp4", "subtitles.ass"];
    case "EXPORT_SUBTITLES": return [`subtitles.${format}`];
    case "DETECT_LANGUAGE": return ["language.json"];
    case "EXTRACT_METADATA": return ["metadata.json"];
    case "GENERATE_THUMBNAIL": return ["thumbnail.jpg"];
    case "GENERATE_PROXY": return ["proxy.mp4"];
    default: return ["transcript.json"];
  }
}
