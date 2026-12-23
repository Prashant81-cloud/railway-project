import mongoose, { Schema, type Document, type Types } from "mongoose";
import { SCENARIO_IDS, type ScenarioId } from "../config/scenarioDefinitions";

export const CLASSIFICATION_STATUSES = [
  "CLASSIFIED",
  "AMBIGUOUS",
  "INSUFFICIENT_EVIDENCE",
  "NEEDS_REVIEW",
  "UNCLASSIFIED",
] as const;
export type ClassificationStatus = (typeof CLASSIFICATION_STATUSES)[number];

export const CLASSIFICATION_REVIEW_STATUSES = [
  "NOT_REVIEWED",
  "APPROVED",
  "CORRECTED",
  "REJECTED",
] as const;
export type ClassificationReviewStatus =
  (typeof CLASSIFICATION_REVIEW_STATUSES)[number];

export interface IAlternativeScenario {
  scenarioId: ScenarioId;
  scenarioName: string;
  reason: string;
}

export interface IClassificationEvidenceRef {
  eventId: Types.ObjectId;
  eventType: string;
  start: number;
  end: number;
  evidenceText: string;
  reason: string;
}

export interface IClassificationCorrectionEntry {
  action: string;
  field: string;
  originalValue?: string | null;
  correctedValue?: string | null;
  note?: string | null;
  timestamp: Date;
}

export interface IScenarioClassification extends Document {
  transactionId: Types.ObjectId;
  recordingId: Types.ObjectId;
  attemptNumber: number;
  scenarioId?: ScenarioId | null;
  scenarioName?: string | null;
  classificationStatus: ClassificationStatus;
  confidence?: number | null;
  supportingEventIds: Types.ObjectId[];
  supportingEvidence: IClassificationEvidenceRef[];
  missingEvidence: string[];
  contradictoryEvidence: string[];
  alternativeScenarios: IAlternativeScenario[];
  reasoningSummary: string;
  scenarioDefinitionVersion: string;
  scenarioDefinitionSource: string;
  classificationMethod: string;
  gateNormalStateInput?: "NORMALLY_OPEN" | "NORMALLY_CLOSED" | null;
  isStale: boolean;
  reviewedStatus: ClassificationReviewStatus;
  originalAiSnapshot: {
    scenarioId?: ScenarioId | null;
    scenarioName?: string | null;
    classificationStatus: ClassificationStatus;
  };
  reviewerCorrections: IClassificationCorrectionEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const evidenceRefSchema = new Schema<IClassificationEvidenceRef>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "OperationalEvent", required: true },
    eventType: { type: String, required: true },
    start: { type: Number, required: true },
    end: { type: Number, required: true },
    evidenceText: { type: String, required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const alternativeSchema = new Schema<IAlternativeScenario>(
  {
    scenarioId: { type: String, enum: SCENARIO_IDS, required: true },
    scenarioName: { type: String, required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const correctionSchema = new Schema<IClassificationCorrectionEntry>(
  {
    action: { type: String, required: true },
    field: { type: String, required: true },
    originalValue: { type: String, default: null },
    correctedValue: { type: String, default: null },
    note: { type: String, default: null, maxlength: 500 },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const scenarioClassificationSchema = new Schema<IScenarioClassification>(
  {
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      required: true,
      index: true,
    },
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    attemptNumber: { type: Number, required: true, min: 1 },
    scenarioId: { type: String, enum: [...SCENARIO_IDS, null], default: null },
    scenarioName: { type: String, default: null },
    classificationStatus: {
      type: String,
      enum: CLASSIFICATION_STATUSES,
      required: true,
    },
    confidence: { type: Number, default: null, min: 0, max: 1 },
    supportingEventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "OperationalEvent" }],
      default: [],
    },
    supportingEvidence: { type: [evidenceRefSchema], default: [] },
    missingEvidence: { type: [String], default: [] },
    contradictoryEvidence: { type: [String], default: [] },
    alternativeScenarios: { type: [alternativeSchema], default: [] },
    reasoningSummary: { type: String, required: true },
    scenarioDefinitionVersion: { type: String, required: true },
    scenarioDefinitionSource: { type: String, required: true },
    classificationMethod: { type: String, default: "deterministic-scenario-v1" },
    gateNormalStateInput: {
      type: String,
      enum: ["NORMALLY_OPEN", "NORMALLY_CLOSED", null],
      default: null,
    },
    isStale: { type: Boolean, default: false },
    reviewedStatus: {
      type: String,
      enum: CLASSIFICATION_REVIEW_STATUSES,
      default: "NOT_REVIEWED",
      required: true,
    },
    originalAiSnapshot: {
      scenarioId: { type: String, enum: [...SCENARIO_IDS, null], default: null },
      scenarioName: { type: String, default: null },
      classificationStatus: {
        type: String,
        enum: CLASSIFICATION_STATUSES,
        required: true,
      },
    },
    reviewerCorrections: { type: [correctionSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

scenarioClassificationSchema.index({ transactionId: 1, attemptNumber: -1 });

export const ScenarioClassification = mongoose.model<IScenarioClassification>(
  "ScenarioClassification",
  scenarioClassificationSchema
);
