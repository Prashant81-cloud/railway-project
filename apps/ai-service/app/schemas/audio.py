from typing import Optional
from pydantic import BaseModel


class AudioMetadata(BaseModel):
    duration_seconds: Optional[float] = None
    sample_rate: Optional[int] = None
    channels: Optional[int] = None
    codec_name: Optional[str] = None
    format_name: Optional[str] = None


class PreparedAudioResponseMetadata(BaseModel):
    original: AudioMetadata
    prepared: AudioMetadata
    prepared_format: str = "wav"
    prepared_codec: str = "pcm_s16le"
    prepared_size_bytes: int
