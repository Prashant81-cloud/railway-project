import mongoose, { Schema, type Document, type Types } from "mongoose";

export const TRANSCRIPTION_STATUSES = [
  "NOT_STARTED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
] as const;

export type TranscriptionStatus = (typeof TRANSCRIPTION_STATUSES)[number];

export interface ITranscriptSegment {
  start: number;
  end: number;
  text: string;
  confidence?: number | null;
}

export interface ITranscription extends Document {
  recordingId: Types.ObjectId;
  language?: string | null;
  languageProbability?: number | null;
  durationSeconds?: number | null;
  fullText: string;
  segments: ITranscriptSegment[];
  modelName: string;
  modelConfiguration: {
    engine: string;
    model: string;
    device: string;
    computeType: string;
    task: string;
    vadFilter: boolean;
  };
  status: TranscriptionStatus;
  errorMessage?: string | null;
  attemptNumber: number;
  createdAt: Date;
  updatedAt: Date;
}

const segmentSchema = new Schema<ITranscriptSegment>(
  {
    start: { type: Number, required: true, min: 0 },
    end: { type: Number, required: true, min: 0 },
    text: { type: String, required: true },
    confidence: { type: Number, default: null, min: 0, max: 1 },
  },
  { _id: false }
);

const transcriptionSchema = new Schema<ITranscription>(
  {
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    language: { type: String, default: null, trim: true },
    languageProbability: { type: Number, default: null, min: 0, max: 1 },
    durationSeconds: { type: Number, default: null, min: 0 },
    fullText: { type: String, default: "" },
    segments: { type: [segmentSchema], default: [] },
    modelName: { type: String, required: true, trim: true },
    modelConfiguration: {
      engine: { type: String, default: "faster-whisper" },
      model: { type: String, required: true },
      device: { type: String, required: true },
      computeType: { type: String, required: true },
      task: { type: String, default: "transcribe" },
      vadFilter: { type: Boolean, default: true },
    },
    status: {
      type: String,
      enum: TRANSCRIPTION_STATUSES,
      default: "PROCESSING",
      required: true,
    },
    errorMessage: { type: String, default: null, maxlength: 2000 },
    attemptNumber: { type: Number, required: true, min: 1, default: 1 },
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

transcriptionSchema.index({ recordingId: 1, createdAt: -1 });
transcriptionSchema.index({ recordingId: 1, status: 1 });

export const Transcription = mongoose.model<ITranscription>(
  "Transcription",
  transcriptionSchema
);
