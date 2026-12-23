import mongoose, { Schema, type Document } from "mongoose";

export const USER_ROLES = ["ADMIN", "REVIEWER", "VIEWER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  stationName?: string | null;
  stationCode?: string | null;
  railwayZone?: string | null;
  railwayDivision?: string | null;
  isActive: boolean;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 200,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: "VIEWER", required: true },
    stationName: { type: String, trim: true, maxlength: 120, default: null },
    stationCode: { type: String, trim: true, uppercase: true, maxlength: 20, default: null },
    railwayZone: { type: String, trim: true, maxlength: 120, default: null },
    railwayDivision: { type: String, trim: true, maxlength: 120, default: null },
    isActive: { type: Boolean, default: true, required: true },
    lastLoginAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

export const User = mongoose.model<IUser>("User", userSchema);
