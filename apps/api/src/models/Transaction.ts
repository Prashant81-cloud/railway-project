import mongoose, { Schema, type Document, type Types } from "mongoose";

export const TRANSACTION_STATUSES = [
  "RECONSTRUCTED",
  "INCOMPLETE",
  "AMBIGUOUS",
  "NEEDS_REVIEW",
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const REVIEW_STATUSES = [
  "NOT_REVIEWED",
  "APPROVED",
  "CORRECTED",
  "REJECTED",
] as const;
export type TransactionReviewStatus = (typeof REVIEW_STATUSES)[number];

export const CORRELATION_STRENGTHS = [
  "STRONG",
  "POSSIBLE",
  "AMBIGUOUS",
  "UNKNOWN",
] as const;
export type CorrelationStrength = (typeof CORRELATION_STRENGTHS)[number];

export interface IEventSequenceItem {
  eventId: Types.ObjectId;
  order: number;
  start: number;
  end: number;
  eventType: string;
  speakerRole: "SM" | "GK" | "UNKNOWN";
}

export interface ITransactionAuditEntry {
  action: string;
  field?: string | null;
  originalValue?: string | null;
  correctedValue?: string | null;
  note?: string | null;
  timestamp: Date;
}

export interface ITransaction extends Document {
  recordingId: Types.ObjectId;
  transactionId: string;
  reconstructionAttempt: number;
  transactionStatus: TransactionStatus;
  primaryTrainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  stationName?: string | null;
  stationCode?: string | null;
  eventIds: Types.ObjectId[];
  eventSequence: IEventSequenceItem[];
  startTime: number;
  endTime: number;
  correlationConfidence?: number | null;
  correlationStrength: CorrelationStrength;
  correlationEvidence: string[];
  ambiguityReasons: string[];
  reviewStatus: TransactionReviewStatus;
  originalAiSnapshot: {
    eventIds: Types.ObjectId[];
    primaryTrainNumber?: string | null;
    gateNumber?: string | null;
    direction?: "UP" | "DN" | null;
    transactionStatus: TransactionStatus;
  };
  auditHistory: ITransactionAuditEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const sequenceItemSchema = new Schema<IEventSequenceItem>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "OperationalEvent", required: true },
    order: { type: Number, required: true, min: 1 },
    start: { type: Number, required: true, min: 0 },
    end: { type: Number, required: true, min: 0 },
    eventType: { type: String, required: true },
    speakerRole: { type: String, enum: ["SM", "GK", "UNKNOWN"], default: "UNKNOWN" },
  },
  { _id: false }
);

const auditSchema = new Schema<ITransactionAuditEntry>(
  {
    action: { type: String, required: true },
    field: { type: String, default: null },
    originalValue: { type: String, default: null },
    correctedValue: { type: String, default: null },
    note: { type: String, default: null, maxlength: 500 },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const transactionSchema = new Schema<ITransaction>(
  {
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    transactionId: { type: String, required: true, trim: true },
    reconstructionAttempt: { type: Number, required: true, min: 1 },
    transactionStatus: {
      type: String,
      enum: TRANSACTION_STATUSES,
      default: "INCOMPLETE",
      required: true,
    },
    primaryTrainNumber: { type: String, default: null },
    gateNumber: { type: String, default: null },
    direction: { type: String, enum: ["UP", "DN", null], default: null },
    stationName: { type: String, default: null },
    stationCode: { type: String, default: null },
    eventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "OperationalEvent" }],
      default: [],
    },
    eventSequence: { type: [sequenceItemSchema], default: [] },
    startTime: { type: Number, required: true, min: 0 },
    endTime: { type: Number, required: true, min: 0 },
    correlationConfidence: { type: Number, default: null, min: 0, max: 1 },
    correlationStrength: {
      type: String,
      enum: CORRELATION_STRENGTHS,
      default: "UNKNOWN",
      required: true,
    },
    correlationEvidence: { type: [String], default: [] },
    ambiguityReasons: { type: [String], default: [] },
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUSES,
      default: "NOT_REVIEWED",
      required: true,
    },
    originalAiSnapshot: {
      eventIds: {
        type: [{ type: Schema.Types.ObjectId, ref: "OperationalEvent" }],
        default: [],
      },
      primaryTrainNumber: { type: String, default: null },
      gateNumber: { type: String, default: null },
      direction: { type: String, enum: ["UP", "DN", null], default: null },
      transactionStatus: { type: String, enum: TRANSACTION_STATUSES, required: true },
    },
    auditHistory: { type: [auditSchema], default: [] },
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

transactionSchema.index({ recordingId: 1, reconstructionAttempt: -1, startTime: 1 });
transactionSchema.index({ reviewStatus: 1 });

export const Transaction = mongoose.model<ITransaction>("Transaction", transactionSchema);
