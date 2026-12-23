import mongoose, { Schema, type Document, type Types } from "mongoose";
import { SPEAKER_ROLES, type SpeakerRole } from "./Speaker";

export const DIARIZATION_STATUSES = [
  "NOT_STARTED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
] as const;

export type DiarizationStatus = (typeof DIARIZATION_STATUSES)[number];

export interface IDiarizationSpeakerSnapshot {
  speakerId: string;
  role: SpeakerRole;
  roleConfidence?: number | null;
  roleAssignmentMethod: string;
  roleEvidence?: string | null;
}

export interface IDiarizationSegment {
  speakerId: string;
  start: number;
  end: number;
  confidence?: number | null;
  overlapsWith: string[];
}

export interface IAlignedTranscriptSegment {
  start: number;
  end: number;
  text: string;
  speakerId?: string | null;
  assignmentStatus: "MATCHED" | "UNCERTAIN" | "UNASSIGNED";
  overlapRatio: number;
  candidateSpeakers: string[];
}

export interface IDiarization extends Document {
  recordingId: Types.ObjectId;
  transcriptionId?: Types.ObjectId | null;
  speakers: IDiarizationSpeakerSnapshot[];
  segments: IDiarizationSegment[];
  alignedTranscript: IAlignedTranscriptSegment[];
  modelName: string;
  modelConfiguration: {
    engine: string;
    model: string;
    device: string;
  };
  status: DiarizationStatus;
  errorMessage?: string | null;
  attemptNumber: number;
  createdAt: Date;
  updatedAt: Date;
}

const speakerSnapshotSchema = new Schema<IDiarizationSpeakerSnapshot>(
  {
    speakerId: { type: String, required: true },
    role: { type: String, enum: SPEAKER_ROLES, default: "UNKNOWN" },
    roleConfidence: { type: Number, default: null, min: 0, max: 1 },
    roleAssignmentMethod: { type: String, default: "INSUFFICIENT_EVIDENCE" },
    roleEvidence: { type: String, default: null },
  },
  { _id: false }
);

const diarizationSegmentSchema = new Schema<IDiarizationSegment>(
  {
    speakerId: { type: String, required: true },
    start: { type: Number, required: true, min: 0 },
    end: { type: Number, required: true, min: 0 },
    confidence: { type: Number, default: null, min: 0, max: 1 },
    overlapsWith: { type: [String], default: [] },
  },
  { _id: false }
);

const alignedSegmentSchema = new Schema<IAlignedTranscriptSegment>(
  {
    start: { type: Number, required: true, min: 0 },
    end: { type: Number, required: true, min: 0 },
    text: { type: String, required: true },
    speakerId: { type: String, default: null },
    assignmentStatus: {
      type: String,
      enum: ["MATCHED", "UNCERTAIN", "UNASSIGNED"],
      default: "UNASSIGNED",
    },
    overlapRatio: { type: Number, default: 0, min: 0, max: 1 },
    candidateSpeakers: { type: [String], default: [] },
  },
  { _id: false }
);

const diarizationSchema = new Schema<IDiarization>(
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
      default: null,
    },
    speakers: { type: [speakerSnapshotSchema], default: [] },
    segments: { type: [diarizationSegmentSchema], default: [] },
    alignedTranscript: { type: [alignedSegmentSchema], default: [] },
    modelName: { type: String, required: true, trim: true },
    modelConfiguration: {
      engine: { type: String, default: "pyannote.audio" },
      model: { type: String, required: true },
      device: { type: String, required: true },
    },
    status: {
      type: String,
      enum: DIARIZATION_STATUSES,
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

diarizationSchema.index({ recordingId: 1, createdAt: -1 });
diarizationSchema.index({ recordingId: 1, status: 1 });

export const Diarization = mongoose.model<IDiarization>(
  "Diarization",
  diarizationSchema
);
