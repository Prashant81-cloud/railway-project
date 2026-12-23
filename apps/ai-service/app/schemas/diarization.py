from typing import Optional
from pydantic import BaseModel


class DiarizedSpeaker(BaseModel):
    speaker_id: str
    role: str = "UNKNOWN"
    role_confidence: Optional[float] = None
    role_assignment_method: str = "INSUFFICIENT_EVIDENCE"
    role_evidence: Optional[str] = None


class DiarizationSegment(BaseModel):
    speaker_id: str
    start: float
    end: float
    confidence: Optional[float] = None
    overlaps_with: list[str] = []


class DiarizationModelConfiguration(BaseModel):
    engine: str = "pyannote.audio"
    model: str
    device: str


class DiarizationResponse(BaseModel):
    success: bool = True
    speakers: list[DiarizedSpeaker]
    segments: list[DiarizationSegment]
    model: str
    model_configuration: DiarizationModelConfiguration
    status: str = "COMPLETED"


class RoleIdentificationRequest(BaseModel):
    speaker_ids: list[str]
    speaker_texts: dict[str, list[str]] = {}


class RoleIdentificationResponse(BaseModel):
    success: bool = True
    speakers: list[DiarizedSpeaker]
