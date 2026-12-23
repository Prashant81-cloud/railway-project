export type EventCategory =
  | "GATE_CLOSURE_INSTRUCTION"
  | "GATE_CLOSED_CONFIRMATION"
  | "GATE_OPENING_PERMISSION"
  | "GATE_OPENED_CONFIRMATION"
  | "TRAIN_PASSAGE_STATEMENT"
  | "TRAIN_DEPARTURE_PASSAGE_NOTIFICATION"
  | "TRAIN_CANCELLATION_STATEMENT"
  | "PREVIOUS_TRAIN_NOT_PASSED_STATEMENT"
  | "GATE_RE_CLOSURE_INSTRUCTION"
  | "GATE_RE_CLOSED_CONFIRMATION"
  | "PN_COMMUNICATED"
  | "OTHER_OPERATIONAL_COMMUNICATION"
  | "UNKNOWN";

export type ExtractionFieldStatus =
  | "EXTRACTED"
  | "UNCERTAIN"
  | "NOT_FOUND"
  | "AMBIGUOUS";

export interface EventEntities {
  trainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  masterPN?: string | null;
  gatePN?: string | null;
  stationName?: string | null;
  stationCode?: string | null;
}

export interface HumanCorrectionEntry {
  field: string;
  originalValue: string | null;
  correctedValue: string | null;
  reason?: string | null;
  correctedAt: string;
}

export interface OperationalEventRecord {
  _id: string;
  recordingId: string;
  transcriptionId: string;
  extractionAttempt: number;
  eventType: EventCategory;
  speakerId?: string | null;
  speakerRole: "SM" | "GK" | "UNKNOWN";
  speakerAttributionAvailable: boolean;
  entities: EventEntities;
  timestamp: {
    start: number;
    end: number;
  };
  evidenceText: string;
  evidenceSegmentIndices: number[];
  confidence?: number | null;
  extractionStatus: ExtractionFieldStatus;
  extractionMethod: string;
  modelName: string;
  notes?: string | null;
  originalAiSnapshot: {
    eventType: EventCategory;
    entities: EventEntities;
    extractionStatus: ExtractionFieldStatus;
  };
  humanCorrections: HumanCorrectionEntry[];
  isHumanCorrected: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedEntityRecord {
  fieldType: string;
  value?: string | null;
  confidence?: number | null;
  extractionStatus: ExtractionFieldStatus;
  evidence: {
    text: string;
    start: number;
    end: number;
    segmentIndices: number[];
  };
  speakerId?: string | null;
  speakerRole: "SM" | "GK" | "UNKNOWN";
}

export interface ExtractionRunRecord {
  _id: string;
  recordingId: string;
  transcriptionId: string;
  attemptNumber: number;
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  speakerAttributionAvailable: boolean;
  entities: ExtractedEntityRecord[];
  eventCount: number;
  modelName: string;
  extractionMethod: string;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractionEnvelope {
  status: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  latest: ExtractionRunRecord | null;
  latestCompleted: ExtractionRunRecord | null;
  historyCount: number;
}

export interface CorrectEventPayload {
  eventType?: EventCategory;
  trainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  masterPN?: string | null;
  gatePN?: string | null;
  extractionStatus?: ExtractionFieldStatus;
  reason?: string;
}
