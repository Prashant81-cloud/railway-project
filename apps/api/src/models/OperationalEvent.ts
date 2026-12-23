import mongoose, { Schema, type Document, type Types } from "mongoose";

export const EVENT_CATEGORIES = [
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
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EXTRACTION_STATUSES = [
  "EXTRACTED",
  "UNCERTAIN",
  "NOT_FOUND",
  "AMBIGUOUS",
] as const;

export type ExtractionFieldStatus = (typeof EXTRACTION_STATUSES)[number];

export interface IEventEntities {
  trainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  masterPN?: string | null;
  gatePN?: string | null;
  stationName?: string | null;
  stationCode?: string | null;
}

export interface IHumanCorrectionEntry {
  field: string;
  originalValue: string | null;
  correctedValue: string | null;
  reason?: string | null;
  correctedAt: Date;
}

export interface IOperationalEvent extends Document {
  recordingId: Types.ObjectId;
  transcriptionId: Types.ObjectId;
  extractionAttempt: number;
  eventType: EventCategory;
  speakerId?: string | null;
  speakerRole: "SM" | "GK" | "UNKNOWN";
  speakerAttributionAvailable: boolean;
  entities: IEventEntities;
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
    entities: IEventEntities;
    extractionStatus: ExtractionFieldStatus;
  };
  humanCorrections: IHumanCorrectionEntry[];
  isHumanCorrected: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const entitiesSchema = new Schema<IEventEntities>(
  {
    trainNumber: { type: String, default: null },
    gateNumber: { type: String, default: null },
    direction: { type: String, enum: ["UP", "DN", null], default: null },
    masterPN: { type: String, default: null },
    gatePN: { type: String, default: null },
    stationName: { type: String, default: null },
    stationCode: { type: String, default: null },
  },
  { _id: false }
);

const correctionSchema = new Schema<IHumanCorrectionEntry>(
  {
    field: { type: String, required: true },
    originalValue: { type: String, default: null },
    correctedValue: { type: String, default: null },
    reason: { type: String, default: null, maxlength: 500 },
    correctedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const operationalEventSchema = new Schema<IOperationalEvent>(
  {
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    transcriptionId: {
      type: Schema.Types.ObjectId,
      ref: "Transcription",
      required: true,
    },
    extractionAttempt: { type: Number, required: true, min: 1 },
    eventType: {
      type: String,
      enum: EVENT_CATEGORIES,
      required: true,
    },
    speakerId: { type: String, default: null },
    speakerRole: {
      type: String,
      enum: ["SM", "GK", "UNKNOWN"],
      default: "UNKNOWN",
      required: true,
    },
    speakerAttributionAvailable: { type: Boolean, default: false },
    entities: { type: entitiesSchema, default: () => ({}) },
    timestamp: {
      start: { type: Number, required: true, min: 0 },
      end: { type: Number, required: true, min: 0 },
    },
    evidenceText: { type: String, required: true },
    evidenceSegmentIndices: { type: [Number], default: [] },
    confidence: { type: Number, default: null, min: 0, max: 1 },
    extractionStatus: {
      type: String,
      enum: EXTRACTION_STATUSES,
      default: "EXTRACTED",
      required: true,
    },
    extractionMethod: { type: String, required: true },
    modelName: { type: String, required: true },
    notes: { type: String, default: null },
    originalAiSnapshot: {
      eventType: { type: String, enum: EVENT_CATEGORIES, required: true },
      entities: { type: entitiesSchema, required: true },
      extractionStatus: {
        type: String,
        enum: EXTRACTION_STATUSES,
        required: true,
      },
    },
    humanCorrections: { type: [correctionSchema], default: [] },
    isHumanCorrected: { type: Boolean, default: false },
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

operationalEventSchema.index({ recordingId: 1, extractionAttempt: -1, "timestamp.start": 1 });
operationalEventSchema.index({ eventType: 1 });

export const OperationalEvent = mongoose.model<IOperationalEvent>(
  "OperationalEvent",
  operationalEventSchema
);
