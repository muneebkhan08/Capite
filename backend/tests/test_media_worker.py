import json
import os
import shutil
import subprocess
from pathlib import Path
from uuid import uuid4

import pytest

pytest.importorskip("pydantic")
pytest.importorskip("uroman")

from media_worker.contracts import Manifest
from media_worker.executor import Job, LeaseLost, storage_url
from media_worker.processors import PROCESSORS


class Control:
    def post(self, action, payload):
        return {}


def fixture_job(directory: Path, kind: str, names=(), settings=None):
    manifest = Manifest(
        jobId=uuid4(), attemptId=uuid4(), fence=1, kind=kind, revisionId=uuid4(),
        settings=settings or {}, inputs={}, outputs=dict.fromkeys(names, "unused"),
    )
    return Job(manifest, Control(), directory)


def test_registry_covers_job_contract():
    assert set(PROCESSORS) == {
        "DETECT_LANGUAGE", "TRANSCRIBE", "RETRANSCRIBE", "TRANSLITERATE", "TRANSLATE",
        "RENDER", "PREVIEW_RENDER", "EXPORT_SUBTITLES", "GENERATE_THUMBNAIL",
        "GENERATE_PROXY", "EXTRACT_METADATA",
    }


def test_only_configured_https_artifact_origin_is_accepted(monkeypatch):
    monkeypatch.setenv("ARTIFACT_HOST", "artifacts.example.com")
    accepted = "https://artifacts.example.com/object?signature=synthetic"
    assert storage_url(accepted) == accepted
    for url in (
        "https://artifacts.example.com@localhost/file?signed=1",
        "https://artifacts.example.com.bad.example/file?signed=1",
        "http://artifacts.example.com/file?signed=1",
        "https://artifacts.example.com/file",
    ):
        with pytest.raises(ValueError):
            storage_url(url)


def test_revoked_lease_kills_a_running_subprocess(tmp_path):
    from threading import Timer

    job = fixture_job(tmp_path, "RENDER")
    alarm = Timer(0.2, job.lost.set)
    alarm.start()
    try:
        with pytest.raises(LeaseLost):
            job.command(["sleep", "15"])
    finally:
        alarm.cancel()


def hindi_transcript():
    return {"language": "hi", "segments": [{
        "start": 0.1, "end": 1.8, "text": "नमस्ते दुनिया",
        "words": [{"word": "नमस्ते", "start": 0.1, "end": 0.8},
                  {"word": " दुनिया", "start": 0.9, "end": 1.8}],
    }]}


def test_hindi_edit_transliterate_render_and_export(tmp_path):
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        pytest.skip("FFmpeg required")
    media = tmp_path / "media"
    subprocess.run([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
        "color=s=320x240:r=25:d=2", "-c:v", "libx264", "-f", "mp4", str(media),
    ], check=True, timeout=15)
    source = tmp_path / "transcript"
    transcript = hindi_transcript()
    # Model the immutable edited revision consumed by the processors.
    transcript["segments"][0]["text"] = "नमस्ते भारत"
    transcript["segments"][0]["words"][1]["word"] = " भारत"
    source.write_text(json.dumps(transcript, ensure_ascii=False), encoding="utf-8")

    transliteration = fixture_job(tmp_path, "TRANSLITERATE", ("transcript.json",))
    transliteration.inputs["transcript"] = source
    PROCESSORS["TRANSLITERATE"](transliteration)
    roman = json.loads(transliteration.artifacts["transcript.json"].read_text())
    assert "bhaarat" in roman["segments"][0]["text"].lower()
    assert roman["sourceLanguage"] == "hi"
    assert roman["language"] == "hi" and roman["outputScript"] == "latin"
    assert roman["segments"][0]["words"][1]["start"] == 0.9
    assert roman["alignment"] == "transformed-word"

    for format_name in ("srt", "vtt", "txt", "ass"):
        filename = f"subtitles.{format_name}"
        export = fixture_job(tmp_path, "EXPORT_SUBTITLES", (filename,), {"exportFormat": format_name})
        export.inputs.update(media=media, transcript=source)
        PROCESSORS["EXPORT_SUBTITLES"](export)
        assert "भारत" in export.artifacts[filename].read_text(encoding="utf-8")

    render = fixture_job(tmp_path, "RENDER", ("video.mp4", "subtitles.ass"))
    render.inputs.update(media=media, transcript=source)
    PROCESSORS["RENDER"](render)
    assert render.artifacts["video.mp4"].stat().st_size > 0
    ass = render.artifacts["subtitles.ass"].read_text(encoding="utf-8")
    assert "भारत" in ass
    assert "Noto Sans Devanagari" in ass


@pytest.mark.skipif(not os.getenv("CAPITE_TEST_MULTILINGUAL_VIDEO"), reason="requires real multilingual media and Whisper model")
def test_real_multilingual_transcription(tmp_path):
    media = Path(os.environ["CAPITE_TEST_MULTILINGUAL_VIDEO"]).resolve()
    detection = fixture_job(tmp_path, "DETECT_LANGUAGE", ("language.json",))
    detection.inputs["media"] = media
    PROCESSORS["DETECT_LANGUAGE"](detection)
    result = json.loads(detection.artifacts["language.json"].read_text())
    assert result["language"] == "hi" and 0 < result["confidence"] <= 1
    transcription = fixture_job(tmp_path, "TRANSCRIBE", ("transcript.json",), {"sourceLanguage": "hi"})
    transcription.inputs["media"] = media
    PROCESSORS["TRANSCRIBE"](transcription)
    content = json.loads(transcription.artifacts["transcript.json"].read_text())
    assert content["language"] == "hi"
    assert any(segment["words"] for segment in content["segments"])
