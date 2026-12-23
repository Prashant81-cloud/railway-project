from typing import Optional
from pydantic import BaseModel


class TranscriptSegment(BaseModel):
    start: float
    end: float
    text: str
    confidence: Optional[float] = None


class AsrModelConfiguration(BaseModel):
    engine: str = "faster-whisper"
    model: str
    device: str
    compute_type: str
    task: str
    vad_filter: bool


class TranscriptionResponse(BaseModel):
    success: bool = True
    language: Optional[str] = None
    language_probability: Optional[float] = None
    duration_seconds: Optional[float] = None
    full_text: str
    segments: list[TranscriptSegment]
    model: str
    model_configuration: AsrModelConfiguration
    status: str = "COMPLETED"
