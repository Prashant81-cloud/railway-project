from typing import Optional
from pydantic import BaseModel


class HealthResponse(BaseModel):
    success: bool
    message: str
    service: str
    ffmpeg_available: bool = False
    asr_model: Optional[str] = None
    asr_loaded: bool = False
    diarization_model: Optional[str] = None
    diarization_loaded: bool = False
    diarization_token_configured: bool = False
