"""Provider-independent media processors. All paths are executor-owned files."""

import functools
import json
import os

from caption_job import generate_ass_from_transcript
from caption_styles import is_valid_caption_style
from subtitle_utils import get_script_config, transcript_to_srt, transcript_to_txt, transcript_to_vtt

from .contracts import Transcript

DEMUXERS = "mov,matroska,webm"
FFMPEG_INPUT = ["-protocol_whitelist", "file,pipe", "-format_whitelist", DEMUXERS]
PROCESSORS = {}


def processor(*kinds):
    def register(function):
        for kind in kinds:
            PROCESSORS[kind] = function
        return function
    return register


def metadata(job):
    result = job.command([
        "ffprobe", "-v", "error", *FFMPEG_INPUT,
        "-show_entries", "format=duration:stream=codec_type,width,height,duration",
        "-of", "json", str(job.inputs["media"]),
    ])
    data = json.loads(result)
    stream = next(item for item in data["streams"] if item["codec_type"] == "video")
    width, height = stream["width"], stream["height"]
    duration = float(data["format"]["duration"])
    if (not 0 < duration <= job.max_duration or not 0 < width <= 4096
            or not 0 < height <= 4096 or width * height > 4096 * 2304):
        raise ValueError("Media dimensions or duration exceed configured limits")
    return {"width": width, "height": height, "duration": duration}


def ffmpeg(job, arguments, name):
    output = job.output(name)
    job.command([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", *FFMPEG_INPUT,
        "-i", str(job.inputs["media"]), *arguments, str(output),
    ])
    return output


@functools.lru_cache(maxsize=1)
def whisper_model():
    from faster_whisper import WhisperModel

    return WhisperModel(
        os.environ.get("WHISPER_MODEL", "base"),
        device=os.environ.get("WHISPER_DEVICE", "cpu"),
        compute_type=os.environ.get("WHISPER_COMPUTE_TYPE", "int8"),
        cpu_threads=int(os.environ.get("WHISPER_CPU_THREADS", "4")),
    )


@processor("EXTRACT_METADATA")
def extract_metadata(job):
    job.write_json("metadata.json", metadata(job))


@processor("DETECT_LANGUAGE", "TRANSCRIBE", "RETRANSCRIBE", "TRANSLATE")
def recognize(job):
    video = metadata(job)
    audio = job.directory / "audio.wav"
    job.command([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", *FFMPEG_INPUT,
        "-i", str(job.inputs["media"]), "-map", "0:a:0", "-vn",
        "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(audio),
    ])
    job.progress(35)
    model = whisper_model()
    job.check()
    from faster_whisper.audio import decode_audio

    settings = job.manifest.settings
    samples = decode_audio(str(audio))
    kind = job.manifest.kind
    if kind == "DETECT_LANGUAGE":
        language, confidence, _ = model.detect_language(
            audio=samples, vad_filter=settings.vad, language_detection_segments=3,
        )
        job.write_json("language.json", {"language": language, "confidence": confidence})
        return

    translate = kind == "TRANSLATE"
    if (settings.outputLanguage and translate and settings.outputLanguage != "en"
            or settings.outputScript != "native"):
        raise ValueError("Whisper translation supports English; use a separate script transformation")
    segments, info = model.transcribe(
        samples, language=settings.sourceLanguage, vad_filter=settings.vad,
        task="translate" if translate else "transcribe", word_timestamps=not translate,
    )
    language = "en" if translate else info.language
    if settings.outputLanguage and settings.outputLanguage != language:
        raise ValueError("Requested output language requires a translation job")
    result = []
    for segment in segments:
        job.check()
        result.append({
            "start": segment.start, "end": segment.end, "text": segment.text.strip(),
            "words": [
                {"word": word.word, "start": word.start, "end": word.end}
                for word in segment.words or []
            ],
        })
        job.progress(min(79, 35 + int(44 * segment.end / video["duration"])))
    job.write_json("transcript.json", {
        "language": language, "sourceLanguage": info.language, "outputLanguage": language,
        "outputScript": "native", "alignment": "segment" if translate else "word",
        "languageConfidence": None if settings.sourceLanguage else info.language_probability,
        "segments": result,
    })


def read_transcript(job):
    transcript = Transcript.model_validate_json(job.inputs["transcript"].read_bytes())
    for segment in transcript.segments:
        if segment.end < segment.start or any(word.end < word.start for word in segment.words):
            raise ValueError("Transcript contains reversed timestamps")
    return transcript.model_dump()


@functools.lru_cache(maxsize=1)
def romanizer():
    from uroman import Uroman

    return Uroman()


@processor("TRANSLITERATE")
def transliterate(job):
    transcript = read_transcript(job)
    if transcript["language"] != "hi" or transcript["outputScript"] != "native":
        raise ValueError("Transliteration requires a native-script Hindi transcript")
    converter = romanizer()
    for segment in transcript["segments"]:
        job.check()
        segment["text"] = converter.romanize_string(segment["text"], lcode="hin")
        for word in segment["words"]:
            word["word"] = converter.romanize_string(word["word"], lcode="hin")
    transcript.update(
        sourceLanguage=transcript["sourceLanguage"] or "hi",
        outputLanguage="hi", outputScript="latin",
        alignment="segment" if transcript["alignment"] == "segment" else "transformed-word",
    )
    job.write_json("transcript.json", transcript)


def subtitles(job, transcript, video):
    if not job.manifest.revisionId:
        raise ValueError("Rendering requires an immutable revision")
    settings = job.manifest.settings
    if not is_valid_caption_style(settings.captionStyle):
        raise ValueError("Unknown caption style")
    output = job.directory / "subtitles.ass"
    render_data = transcript
    if transcript["alignment"] == "segment":
        render_data = {**transcript, "segments": [
            {**segment, "words": [{"word": segment["text"], "start": segment["start"], "end": segment["end"]}]}
            for segment in transcript["segments"] if segment["text"]
        ]}
    language = "en" if transcript["outputScript"] == "latin" else transcript["language"]
    script, _ = get_script_config(language)
    fallback_font = {
        "arabic": "Noto Sans Arabic",
        "devanagari": "Noto Sans Devanagari",
        "hebrew": "Noto Sans Hebrew",
        "thai": "Noto Sans Thai",
        "cjk": {"ko": "Noto Sans CJK KR", "ja": "Noto Sans CJK JP"}.get(language, "Noto Sans CJK SC"),
    }.get(script, "Noto Sans")
    success = generate_ass_from_transcript(
        render_data, video["duration"], str(output), settings.captionStyle,
        settings.captionPosition, language,
        video["width"], video["height"], custom_font=settings.customFont,
        font_weight=settings.fontWeight, weight_transition=settings.weightTransition,
        primary_color=settings.primaryColor, highlight_color=settings.highlightColor,
        outline_color=settings.outlineColor, background_color=settings.backgroundColor,
        font_style=settings.fontStyle, text_casing=settings.textCasing, fallback_font=fallback_font,
    )
    if not success:
        raise ValueError("No renderable subtitles")
    return output


@processor("RENDER", "PREVIEW_RENDER")
def render(job):
    video = metadata(job)
    path = subtitles(job, read_transcript(job), video)
    job.artifacts["subtitles.ass"] = path
    job.progress(45)
    preview = job.manifest.kind == "PREVIEW_RENDER"
    filters = "ass=subtitles.ass"
    if preview:
        filters += ",scale=-2:min(480\\,ih)"
    ffmpeg(job, [
        "-vf", filters, *(["-t", "30"] if preview else []),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-c:a", "aac", "-movflags", "+faststart",
    ], "video.mp4")


@processor("EXPORT_SUBTITLES")
def export(job):
    transcript = read_transcript(job)
    fmt = job.manifest.settings.exportFormat
    if not job.manifest.revisionId:
        raise ValueError("Export requires an immutable revision")
    if fmt == "ass":
        job.artifacts["subtitles.ass"] = subtitles(job, transcript, metadata(job))
    else:
        exporters = {"srt": transcript_to_srt, "vtt": transcript_to_vtt, "txt": transcript_to_txt}
        job.output(f"subtitles.{fmt}").write_text(exporters[fmt](transcript), encoding="utf-8")


@processor("GENERATE_THUMBNAIL")
def thumbnail(job):
    metadata(job)
    ffmpeg(job, ["-frames:v", "1", "-vf", "scale=320:-2"], "thumbnail.jpg")


@processor("GENERATE_PROXY")
def proxy(job):
    metadata(job)
    ffmpeg(job, [
        "-vf", "scale=-2:min(720\\,ih)", "-c:v", "libx264", "-preset", "veryfast",
        "-c:a", "aac", "-movflags", "+faststart",
    ], "proxy.mp4")
