import mongoose, { Schema, type Document } from "mongoose";
import { SCENARIO_IDS, type ScenarioId } from "../config/scenarioDefinitions";

export const RULE_VERIFICATION_STATUSES = [
  "VERIFIED",
  "PROVISIONAL",
  "INACTIVE",
] as const;
export type RuleVerificationStatus = (typeof RULE_VERIFICATION_STATUSES)[number];

export interface IRequiredEventRule {
  eventType: string;
  description?: string | null;
}

export interface IRequiredSequenceRule {
  fromEventType: string;
  toEventType: string;
  description?: string | null;
}

export interface IRoleRequirementRule {
  eventType: string;
  expectedRole: "SM" | "GK";
}

export interface IPnRequirementRule {
  requireMasterPN?: boolean;
  requireGatePN?: boolean;
  requireEquality?: boolean;
  masterPnExpectedRole?: "SM" | "GK" | null;
  gatePnExpectedRole?: "SM" | "GK" | null;
  requireMasterBeforeGate?: boolean;
  description?: string | null;
}

export interface IEntityRequirementRule {
  eventType: string;
  entity: "trainNumber" | "gateNumber" | "direction";
  description?: string | null;
}

export interface ITimingRequirementRule {
  fromEventType: string;
  toEventType: string;
  fromEventFilter?: "ANY" | "MASTER_PN" | "GATE_PN" | null;
  toEventFilter?: "ANY" | "MASTER_PN" | "GATE_PN" | null;
  minSeconds?: number | null;
  maxSeconds?: number | null;
  unit?: string;
  description?: string | null;
}

export interface IRailwayRule extends Document {
  ruleId: string;
  version: number;
  ruleName: string;
  description?: string | null;
  scenarioId: ScenarioId;
  sourceDocument: string;
  sourceVersion?: string | null;
  sourceSection?: string | null;
  sourcePage?: string | null;
  sourceReference?: string | null;
  effectiveFrom?: Date | null;
  effectiveUntil?: Date | null;
  applicableZones: string[];
  applicableDivisions: string[];
  applicableStations: string[];
  applicableGateConfigurations: Array<"NORMALLY_OPEN" | "NORMALLY_CLOSED">;
  requiredEvents: IRequiredEventRule[];
  requiredSequence: IRequiredSequenceRule[];
  roleRequirements: IRoleRequirementRule[];
  pnRequirements?: IPnRequirementRule | null;
  entityRequirements: IEntityRequirementRule[];
  timingRequirements: ITimingRequirementRule[];
  exceptions: string[];
  sourceUrl?: string | null;
  sourceAuthority?: string | null;
  sourceExcerpt?: string | null;
  verificationNotes?: string | null;
  verificationStatus: RuleVerificationStatus;
  enabled: boolean;
  createdBy?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: Date | null;
  modifiedBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const railwayRuleSchema = new Schema<IRailwayRule>(
  {
    ruleId: { type: String, required: true, trim: true, uppercase: true },
    version: { type: Number, required: true, min: 1, default: 1 },
    ruleName: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: null, maxlength: 1500 },
    scenarioId: { type: String, enum: SCENARIO_IDS, required: true, index: true },
    sourceDocument: { type: String, required: true, trim: true, maxlength: 250 },
    sourceVersion: { type: String, default: null, trim: true },
    sourceSection: { type: String, default: null, trim: true },
    sourcePage: { type: String, default: null, trim: true },
    sourceReference: { type: String, default: null, trim: true },
    effectiveFrom: { type: Date, default: null },
    effectiveUntil: { type: Date, default: null },
    applicableZones: { type: [String], default: [] },
    applicableDivisions: { type: [String], default: [] },
    applicableStations: { type: [String], default: [] },
    applicableGateConfigurations: {
      type: [String],
      enum: ["NORMALLY_OPEN", "NORMALLY_CLOSED"],
      default: [],
    },
    requiredEvents: {
      type: [
        {
          eventType: { type: String, required: true },
          description: { type: String, default: null },
        },
      ],
      default: [],
      _id: false,
    },
    requiredSequence: {
      type: [
        {
          fromEventType: { type: String, required: true },
          toEventType: { type: String, required: true },
          description: { type: String, default: null },
        },
      ],
      default: [],
      _id: false,
    },
    roleRequirements: {
      type: [
        {
          eventType: { type: String, required: true },
          expectedRole: { type: String, enum: ["SM", "GK"], required: true },
        },
      ],
      default: [],
      _id: false,
    },
    pnRequirements: {
      type: {
        requireMasterPN: { type: Boolean, default: false },
        requireGatePN: { type: Boolean, default: false },
        requireEquality: { type: Boolean, default: false },
        masterPnExpectedRole: { type: String, enum: ["SM", "GK", null], default: null },
        gatePnExpectedRole: { type: String, enum: ["SM", "GK", null], default: null },
        requireMasterBeforeGate: { type: Boolean, default: false },
        description: { type: String, default: null },
      },
      default: null,
      _id: false,
    },
    entityRequirements: {
      type: [
        {
          eventType: { type: String, required: true },
          entity: {
            type: String,
            enum: ["trainNumber", "gateNumber", "direction"],
            required: true,
          },
          description: { type: String, default: null },
        },
      ],
      default: [],
      _id: false,
    },
    sourceUrl: { type: String, default: null, trim: true },
    sourceAuthority: { type: String, default: null, trim: true },
    sourceExcerpt: { type: String, default: null, maxlength: 4000 },
    verificationNotes: { type: String, default: null, maxlength: 2000 },
    timingRequirements: {
      type: [
        {
          fromEventType: { type: String, required: true },
          toEventType: { type: String, required: true },
          fromEventFilter: {
            type: String,
            enum: ["ANY", "MASTER_PN", "GATE_PN", null],
            default: "ANY",
          },
          toEventFilter: {
            type: String,
            enum: ["ANY", "MASTER_PN", "GATE_PN", null],
            default: "ANY",
          },
          minSeconds: { type: Number, default: null, min: 0 },
          maxSeconds: { type: Number, default: null, min: 0 },
          unit: { type: String, default: "seconds" },
          description: { type: String, default: null },
        },
      ],
      default: [],
      _id: false,
    },
    exceptions: { type: [String], default: [] },
    verificationStatus: {
      type: String,
      enum: RULE_VERIFICATION_STATUSES,
      default: "PROVISIONAL",
      required: true,
    },
    enabled: { type: Boolean, default: false, required: true },
    createdBy: { type: String, default: "system" },
    verifiedBy: { type: String, default: null },
    verifiedAt: { type: Date, default: null },
    modifiedBy: { type: String, default: null },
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

railwayRuleSchema.index({ ruleId: 1, version: 1 }, { unique: true });
railwayRuleSchema.index({ scenarioId: 1, verificationStatus: 1, enabled: 1 });

export const RailwayRule = mongoose.model<IRailwayRule>(
  "RailwayRule",
  railwayRuleSchema
);
