import mongoose, { Schema, type Document, type Types } from "mongoose";
import { SCENARIO_IDS, type ScenarioId } from "../config/scenarioDefinitions";

export const REVIEW_QUEUE_STATUSES = [
  "PENDING",
  "ASSIGNED",
  "IN_REVIEW",
  "APPROVED",
  "CORRECTED",
  "REJECTED",
  "NEEDS_MORE_INFORMATION",
] as const;
export type ReviewQueueStatus = (typeof REVIEW_QUEUE_STATUSES)[number];

export interface IReviewDecisionEntry {
  decision: ReviewQueueStatus;
  comment?: string | null;
  reviewerId?: string | null;
  reviewerEmail?: string | null;
  timestamp: Date;
}

export interface IReviewQueueItem extends Document {
  recordingId: Types.ObjectId;
  transactionId: Types.ObjectId;
  scenarioId?: ScenarioId | null;
  complianceStatus?: string | null;
  reasons: string[];
  reviewStatus: ReviewQueueStatus;
  assignedReviewerId?: string | null;
  assignedReviewerEmail?: string | null;
  latestComment?: string | null;
  decisionHistory: IReviewDecisionEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const decisionSchema = new Schema<IReviewDecisionEntry>(
  {
    decision: { type: String, enum: REVIEW_QUEUE_STATUSES, required: true },
    comment: { type: String, default: null, maxlength: 1000 },
    reviewerId: { type: String, default: null },
    reviewerEmail: { type: String, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const reviewQueueItemSchema = new Schema<IReviewQueueItem>(
  {
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      required: true,
      unique: true,
    },
    scenarioId: { type: String, enum: [...SCENARIO_IDS, null], default: null },
    complianceStatus: { type: String, default: null },
    reasons: { type: [String], default: [] },
    reviewStatus: {
      type: String,
      enum: REVIEW_QUEUE_STATUSES,
      default: "PENDING",
      required: true,
      index: true,
    },
    assignedReviewerId: { type: String, default: null },
    assignedReviewerEmail: { type: String, default: null },
    latestComment: { type: String, default: null, maxlength: 1000 },
    decisionHistory: { type: [decisionSchema], default: [] },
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

reviewQueueItemSchema.index({ createdAt: -1 });

export const ReviewQueueItem = mongoose.model<IReviewQueueItem>(
  "ReviewQueueItem",
  reviewQueueItemSchema
);
