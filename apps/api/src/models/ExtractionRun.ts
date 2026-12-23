import mongoose, { Schema, type Document, type Types } from "mongoose";
import { EXTRACTION_STATUSES, type ExtractionFieldStatus } from "./OperationalEvent";

export interface IExtractedEntityRecord {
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

export interface IExtractionRun extends Document {
  recordingId: Types.ObjectId;
  transcriptionId: Types.ObjectId;
  attemptNumber: number;
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  speakerAttributionAvailable: boolean;
  entities: IExtractedEntityRecord[];
  eventCount: number;
  modelName: string;
  extractionMethod: string;
  errorMessage?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const extractedEntitySchema = new Schema<IExtractedEntityRecord>(
  {
    fieldType: { type: String, required: true },
    value: { type: String, default: null },
    confidence: { type: Number, default: null, min: 0, max: 1 },
    extractionStatus: {
      type: String,
      enum: EXTRACTION_STATUSES,
      default: "EXTRACTED",
    },
    evidence: {
      text: { type: String, required: true },
      start: { type: Number, required: true, min: 0 },
      end: { type: Number, required: true, min: 0 },
      segmentIndices: { type: [Number], default: [] },
    },
    speakerId: { type: String, default: null },
    speakerRole: {
      type: String,
      enum: ["SM", "GK", "UNKNOWN"],
      default: "UNKNOWN",
    },
  },
  { _id: false }
);

const extractionRunSchema = new Schema<IExtractionRun>(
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
    attemptNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ["PROCESSING", "COMPLETED", "FAILED"],
      default: "PROCESSING",
      required: true,
    },
    speakerAttributionAvailable: { type: Boolean, default: false },
    entities: { type: [extractedEntitySchema], default: [] },
    eventCount: { type: Number, default: 0, min: 0 },
    modelName: { type: String, required: true },
    extractionMethod: { type: String, required: true },
    errorMessage: { type: String, default: null, maxlength: 2000 },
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

extractionRunSchema.index({ recordingId: 1, createdAt: -1 });

export const ExtractionRun = mongoose.model<IExtractionRun>(
  "ExtractionRun",
  extractionRunSchema
);
