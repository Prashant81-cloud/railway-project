from typing import Literal, Optional
from pydantic import BaseModel, Field

ExtractionStatus = Literal["EXTRACTED", "UNCERTAIN", "NOT_FOUND", "AMBIGUOUS"]

EventCategory = Literal[
    "GATE_CLOSURE_INSTRUCTION",
    "GATE_CLOSED_CONFIRMATION",
    "GATE_OPENING_PERMISSION",
    "GATE_OPENED_CONFIRMATION",
    "TRAIN_PASSAGE_STATEMENT",
    "TRAIN_DEPARTURE_PASSAGE_NOTIFICATION",
    "TRAIN_CANCELLATION_STATEMENT",
    "PREVIOUS_TRAIN_NOT_PASSED_STATEMENT",
    "GATE_RE_CLOSURE_INSTRUCTION",
    "GATE_RE_CLOSED_CONFIRMATION",
    "PN_COMMUNICATED",
    "OTHER_OPERATIONAL_COMMUNICATION",
    "UNKNOWN",
]

EntityFieldType = Literal[
    "MASTER_PN",
    "GATE_PN",
    "TRAIN_NUMBER",
    "LC_GATE_NUMBER",
    "DIRECTION",
    "STATION_NAME",
    "STATION_CODE",
]


class ExtractionInputSegment(BaseModel):
    index: int
    start: float = Field(ge=0)
    end: float = Field(ge=0)
    text: str
    speaker_id: Optional[str] = None
    speaker_role: Optional[Literal["SM", "GK", "UNKNOWN"]] = None


class ExtractionRequest(BaseModel):
    recording_id: Optional[str] = None
    language: Optional[str] = None
    speaker_attribution_available: bool = False
    segments: list[ExtractionInputSegment]


class FieldEvidence(BaseModel):
    text: str
    start: float
    end: float
    segment_indices: list[int] = []


class ExtractedField(BaseModel):
    field_type: EntityFieldType
    value: Optional[str] = None
    confidence: Optional[float] = None
    extraction_status: ExtractionStatus = "EXTRACTED"
    evidence: FieldEvidence
    speaker_id: Optional[str] = None
    speaker_role: Literal["SM", "GK", "UNKNOWN"] = "UNKNOWN"


class EventEntities(BaseModel):
    train_number: Optional[str] = None
    gate_number: Optional[str] = None
    direction: Optional[Literal["UP", "DN"]] = None
    master_pn: Optional[str] = None
    gate_pn: Optional[str] = None
    station_name: Optional[str] = None
    station_code: Optional[str] = None


class EventTimestamp(BaseModel):
    start: float
    end: float


class ExtractedEvent(BaseModel):
    event_type: EventCategory
    speaker_id: Optional[str] = None
    speaker_role: Literal["SM", "GK", "UNKNOWN"] = "UNKNOWN"
    speaker_attribution_available: bool = False
    entities: EventEntities
    timestamp: EventTimestamp
    evidence_text: str
    evidence_segment_indices: list[int] = []
    confidence: Optional[float] = None
    extraction_status: ExtractionStatus = "EXTRACTED"
    notes: Optional[str] = None


class ExtractionResponse(BaseModel):
    success: bool = True
    model_name: str = "deterministic-multilingual-v1"
    extraction_method: str = "rule-based-nlp"
    speaker_attribution_available: bool = False
    entities: list[ExtractedField]
    events: list[ExtractedEvent]
    status: str = "COMPLETED"
