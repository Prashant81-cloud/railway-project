import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface IUnassignedEventInfo {
  eventId: Types.ObjectId;
  reason: string;
}

export interface IReconstructionRun extends Document {
  recordingId: Types.ObjectId;
  attemptNumber: number;
  status: "COMPLETED" | "FAILED";
  method: string;
  transactionCount: number;
  unassignedEventIds: Types.ObjectId[];
  unassignedDetails: IUnassignedEventInfo[];
  errorMessage?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const unassignedDetailSchema = new Schema<IUnassignedEventInfo>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "OperationalEvent", required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const reconstructionRunSchema = new Schema<IReconstructionRun>(
  {
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    attemptNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ["COMPLETED", "FAILED"],
      default: "COMPLETED",
      required: true,
    },
    method: { type: String, default: "deterministic-correlation-v1", required: true },
    transactionCount: { type: Number, default: 0, min: 0 },
    unassignedEventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "OperationalEvent" }],
      default: [],
    },
    unassignedDetails: { type: [unassignedDetailSchema], default: [] },
    errorMessage: { type: String, default: null },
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

reconstructionRunSchema.index({ recordingId: 1, attemptNumber: -1 });

export const ReconstructionRun = mongoose.model<IReconstructionRun>(
  "ReconstructionRun",
  reconstructionRunSchema
);
