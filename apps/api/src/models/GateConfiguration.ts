import mongoose, { Schema, type Document } from "mongoose";

export interface IGateConfiguration extends Document {
  stationName: string;
  stationCode: string;
  gateNumber: string;
  normalState: "NORMALLY_OPEN" | "NORMALLY_CLOSED";
  location: "INSIDE_FIRST_STOP_SIGNAL" | "OUTSIDE_FIRST_STOP_SIGNAL";
  isInterlocked: boolean;
  hasTelephone: boolean;
  railwayZone?: string | null;
  railwayDivision?: string | null;
  dataSource: "SYNTHETIC_DEMO" | "VERIFIED_SWR";
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const gateConfigSchema = new Schema<IGateConfiguration>(
  {
    stationName: { type: String, required: true, trim: true },
    stationCode: { type: String, required: true, trim: true, uppercase: true },
    gateNumber: { type: String, required: true, trim: true, uppercase: true },
    normalState: {
      type: String,
      enum: ["NORMALLY_OPEN", "NORMALLY_CLOSED"],
      required: true,
    },
    location: {
      type: String,
      enum: ["INSIDE_FIRST_STOP_SIGNAL", "OUTSIDE_FIRST_STOP_SIGNAL"],
      required: true,
    },
    isInterlocked: { type: Boolean, default: false },
    hasTelephone: { type: Boolean, default: true },
    railwayZone: { type: String, default: null },
    railwayDivision: { type: String, default: null },
    dataSource: {
      type: String,
      enum: ["SYNTHETIC_DEMO", "VERIFIED_SWR"],
      default: "SYNTHETIC_DEMO",
      required: true,
    },
    notes: { type: String, default: null },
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

gateConfigSchema.index({ stationCode: 1, gateNumber: 1 }, { unique: true });

export const GateConfiguration = mongoose.model<IGateConfiguration>(
  "GateConfiguration",
  gateConfigSchema
);
