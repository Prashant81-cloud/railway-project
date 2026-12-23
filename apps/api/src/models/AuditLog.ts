import mongoose, { Schema, type Document } from "mongoose";

export interface IAuditLog extends Document {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValue?: unknown;
  updatedValue?: unknown;
  result: "SUCCESS" | "FAILURE" | "DENIED";
  reason?: string | null;
  requestId?: string | null;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: String, default: null, index: true },
    actorEmail: { type: String, default: null },
    actorRole: { type: String, default: null },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, default: null, index: true },
    previousValue: { type: Schema.Types.Mixed, default: null },
    updatedValue: { type: Schema.Types.Mixed, default: null },
    result: {
      type: String,
      enum: ["SUCCESS", "FAILURE", "DENIED"],
      default: "SUCCESS",
      required: true,
    },
    reason: { type: String, default: null, maxlength: 500 },
    requestId: { type: String, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

auditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
