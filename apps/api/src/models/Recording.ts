import mongoose, { Schema, type Document } from "mongoose";

export const PROCESSING_STATUSES = [
  "UPLOADED",
  "VALIDATING",
  "READY_FOR_PROCESSING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "REVIEW_REQUIRED",
] as const;

export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export interface IRecording extends Document {
  title: string;
  originalFilename: string;
  storedFilename: string;
  storageKey: string;
  mimeType: string;
  fileExtension: string;
  fileSize: number;
  recordingDate: Date;
  stationName?: string | null;
  stationCode?: string | null;
  gateNumber?: string | null;
  extractedGateNumbers?: string[];
  railwayZone?: string | null;
  railwayDivision?: string | null;
  sourceIdentifier?: string | null;
  description?: string | null;
  recordingStartTime?: string | null;
  recordingEndTime?: string | null;
  durationSeconds?: number | null;
  metadataSource: "USER_UPLOAD";
  processingStatus: ProcessingStatus;
  processingError?: string | null;
  transcriptionStatus: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  diarizationStatus: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  extractionStatus: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  reconstructionStatus: "NOT_STARTED" | "COMPLETED" | "FAILED";
  preparedAudioStorageKey?: string | null;
  preparedAudioFormat?: string | null;
  preparedAudioSampleRate?: number | null;
  preparedAudioChannels?: number | null;
  preparedAudioDurationSeconds?: number | null;
  preparedAudioSize?: number | null;
  lastPreparedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const recordingSchema = new Schema<IRecording>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    originalFilename: { type: String, required: true, trim: true, maxlength: 255 },
    storedFilename: { type: String, required: true, unique: true, trim: true },
    storageKey: { type: String, required: true, unique: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    fileExtension: { type: String, required: true, trim: true, lowercase: true },
    fileSize: { type: Number, required: true, min: 1 },
    recordingDate: { type: Date, required: true },
    stationName: { type: String, default: null, trim: true, maxlength: 120 },
    stationCode: { type: String, default: null, trim: true, uppercase: true, maxlength: 20 },
    gateNumber: { type: String, default: null, trim: true, maxlength: 40 },
    extractedGateNumbers: { type: [String], default: [] },
    railwayZone: { type: String, default: null, trim: true, maxlength: 80 },
    railwayDivision: { type: String, default: null, trim: true, maxlength: 80 },
    sourceIdentifier: { type: String, default: null, trim: true, maxlength: 120 },
    description: { type: String, default: null, trim: true, maxlength: 1000 },
    recordingStartTime: { type: String, default: null, trim: true, maxlength: 40 },
    recordingEndTime: { type: String, default: null, trim: true, maxlength: 40 },
    durationSeconds: { type: Number, default: null, min: 0 },
    metadataSource: {
      type: String,
      enum: ["USER_UPLOAD"],
      default: "USER_UPLOAD",
      required: true,
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUSES,
      default: "READY_FOR_PROCESSING",
      required: true,
    },
    processingError: { type: String, default: null, maxlength: 1000 },
    transcriptionStatus: {
      type: String,
      enum: ["NOT_STARTED", "PROCESSING", "COMPLETED", "FAILED"],
      default: "NOT_STARTED",
      required: true,
    },
    diarizationStatus: {
      type: String,
      enum: ["NOT_STARTED", "PROCESSING", "COMPLETED", "FAILED"],
      default: "NOT_STARTED",
      required: true,
    },
    extractionStatus: {
      type: String,
      enum: ["NOT_STARTED", "PROCESSING", "COMPLETED", "FAILED"],
      default: "NOT_STARTED",
      required: true,
    },
    reconstructionStatus: {
      type: String,
      enum: ["NOT_STARTED", "COMPLETED", "FAILED"],
      default: "NOT_STARTED",
      required: true,
    },
    preparedAudioStorageKey: { type: String, default: null, trim: true },
    preparedAudioFormat: { type: String, default: null, trim: true },
    preparedAudioSampleRate: { type: Number, default: null, min: 1 },
    preparedAudioChannels: { type: Number, default: null, min: 1 },
    preparedAudioDurationSeconds: { type: Number, default: null, min: 0 },
    preparedAudioSize: { type: Number, default: null, min: 0 },
    lastPreparedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        delete ret.storedFilename;
        return ret;
      },
    },
  }
);

recordingSchema.index({ recordingDate: -1 });
recordingSchema.index({ processingStatus: 1 });
recordingSchema.index({ gateNumber: 1 });
recordingSchema.index({ stationCode: 1 });
recordingSchema.index({ createdAt: -1 });

export const Recording = mongoose.model<IRecording>("Recording", recordingSchema);
