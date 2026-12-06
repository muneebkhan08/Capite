"""The control plane grants access to individual immutable inputs and attempt outputs."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

JobType = Literal[
    "DETECT_LANGUAGE", "TRANSCRIBE", "RETRANSCRIBE", "TRANSLITERATE", "TRANSLATE",
    "RENDER", "PREVIEW_RENDER", "EXPORT_SUBTITLES", "GENERATE_THUMBNAIL",
    "GENERATE_PROXY", "EXTRACT_METADATA",
]
Language = Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}$")]
Color = Annotated[str, StringConstraints(pattern=r"^(#[0-9A-Fa-f]{6}|none)$")]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Settings(Contract):
    sourceLanguage: Language | None = None
    outputLanguage: Language | None = None
    outputScript: Literal["native", "latin"] = "native"
    vad: bool = True
    captionStyle: str = Field(default="hormozi", max_length=64)
    captionPosition: int = Field(default=10, ge=5, le=50)
    customFont: str | None = Field(default=None, max_length=80, pattern=r"^[\w .-]+$")
    fontWeight: Literal["default", "light", "regular", "medium", "bold", "extra-bold"] | None = None
    weightTransition: Literal["none", "light-to-bold", "bold-to-light"] = "none"
    fontStyle: Literal["default", "normal", "italic"] | None = None
    textCasing: Literal["default", "uppercase", "title", "original"] | None = None
    primaryColor: Color | None = None
    highlightColor: Color | None = None
    outlineColor: Color | None = None
    backgroundColor: Color | None = None
    exportFormat: Literal["ass", "srt", "vtt", "txt"] = "srt"


class Manifest(Contract):
    jobId: UUID
    attemptId: UUID
    fence: int = Field(gt=0)
    kind: JobType
    revisionId: UUID | None = None
    inputs: dict[Literal["media", "transcript"], str]
    outputs: dict[str, str]
    settings: Settings


class Execution(Contract):
    attemptId: UUID
    token: str = Field(min_length=32, max_length=4096)


class Word(Contract):
    word: str = Field(max_length=2048)
    start: float = Field(ge=0)
    end: float = Field(ge=0)


class Segment(Contract):
    id: str | None = None
    start: float = Field(ge=0)
    end: float = Field(ge=0)
    text: str = Field(max_length=32768)
    words: list[Word] = Field(max_length=20000)


class Transcript(Contract):
    language: Language
    sourceLanguage: Language | None = None
    outputLanguage: Language | None = None
    outputScript: Literal["native", "latin"] = "native"
    languageConfidence: float | None = Field(default=None, ge=0, le=1)
    alignment: Literal["word", "transformed-word", "segment"] = "word"
    segments: list[Segment] = Field(max_length=20000)
