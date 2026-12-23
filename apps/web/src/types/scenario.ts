export type ScenarioId =
  | "NORMAL_CLOSURE_NORMALLY_OPEN"
  | "PREVIOUS_TRAIN_NOT_PASSED"
  | "TRAIN_MOVEMENT_CANCELLED"
  | "CLOSURE_CONFIRMATION_NORMALLY_CLOSED"
  | "RECLOSURE_AFTER_PERMITTED_OPENING"
  | "PERMISSION_TO_OPEN_GATE";

export type ClassificationStatus =
  | "CLASSIFIED"
  | "AMBIGUOUS"
  | "INSUFFICIENT_EVIDENCE"
  | "NEEDS_REVIEW"
  | "UNCLASSIFIED";

export type ClassificationReviewStatus =
  | "NOT_REVIEWED"
  | "APPROVED"
  | "CORRECTED"
  | "REJECTED";

export type GateNormalState = "NORMALLY_OPEN" | "NORMALLY_CLOSED";

export interface ScenarioDefinition {
  scenarioId: ScenarioId;
  scenarioName: string;
  description: string;
  version: string;
  definitionStatus: "PROVISIONAL" | "VERIFIED";
  source: string;
}

export interface ClassificationEvidenceRef {
  eventId: string;
  eventType: string;
  start: number;
  end: number;
  evidenceText: string;
  reason: string;
}

export interface AlternativeScenario {
  scenarioId: ScenarioId;
  scenarioName: string;
  reason: string;
}

export interface ScenarioClassificationRecord {
  _id: string;
  transactionId: string;
  recordingId: string;
  attemptNumber: number;
  scenarioId?: ScenarioId | null;
  scenarioName?: string | null;
  classificationStatus: ClassificationStatus;
  confidence?: number | null;
  supportingEvidence: ClassificationEvidenceRef[];
  missingEvidence: string[];
  contradictoryEvidence: string[];
  alternativeScenarios: AlternativeScenario[];
  reasoningSummary: string;
  scenarioDefinitionVersion: string;
  scenarioDefinitionSource: string;
  gateNormalStateInput?: GateNormalState | null;
  isStale: boolean;
  reviewedStatus: ClassificationReviewStatus;
  reviewerCorrections: Array<{
    action: string;
    field: string;
    originalValue?: string | null;
    correctedValue?: string | null;
    note?: string | null;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}
