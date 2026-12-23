import mongoose, { Schema, type Document, type Types } from "mongoose";

export const SPEAKER_ROLES = ["SM", "GK", "UNKNOWN"] as const;
export type SpeakerRole = (typeof SPEAKER_ROLES)[number];

export interface ISpeaker extends Document {
  recordingId: Types.ObjectId;
  speakerId: string;
  aiAssignedRole: SpeakerRole;
  aiRoleConfidence?: number | null;
  aiRoleMethod: string;
  aiRoleEvidence?: string | null;
  humanRole?: SpeakerRole | null;
  humanRoleNote?: string | null;
  humanRoleUpdatedAt?: Date | null;
  assignedRole: SpeakerRole;
  createdAt: Date;
  updatedAt: Date;
}

const speakerSchema = new Schema<ISpeaker>(
  {
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    speakerId: { type: String, required: true, trim: true },
    aiAssignedRole: {
      type: String,
      enum: SPEAKER_ROLES,
      default: "UNKNOWN",
      required: true,
    },
    aiRoleConfidence: { type: Number, default: null, min: 0, max: 1 },
    aiRoleMethod: {
      type: String,
      default: "INSUFFICIENT_EVIDENCE",
      required: true,
      trim: true,
    },
    aiRoleEvidence: { type: String, default: null, maxlength: 500 },
    humanRole: {
      type: String,
      enum: [...SPEAKER_ROLES, null],
      default: null,
    },
    humanRoleNote: { type: String, default: null, maxlength: 500 },
    humanRoleUpdatedAt: { type: Date, default: null },
    assignedRole: {
      type: String,
      enum: SPEAKER_ROLES,
      default: "UNKNOWN",
      required: true,
    },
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

speakerSchema.index({ recordingId: 1, speakerId: 1 }, { unique: true });

export const Speaker = mongoose.model<ISpeaker>("Speaker", speakerSchema);
