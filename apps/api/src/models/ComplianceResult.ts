import mongoose, { Schema, type Document, type Types } from "mongoose";
import { SCENARIO_IDS, type ScenarioId } from "../config/scenarioDefinitions";
import { RULE_VERIFICATION_STATUSES, type RuleVerificationStatus } from "./RailwayRule";

export const COMPLIANCE_STATUSES = [
  "COMPLIANT",
  "POTENTIAL_DEVIATION",
  "REVIEW_REQUIRED",
  "INSUFFICIENT_EVIDENCE",
  "NOT_EVALUATED",
] as const;
export type ComplianceStatus = (typeof COMPLIANCE_STATUSES)[number];

export const CHECK_STATUSES = [
  "PASS",
  "FAIL",
  "REVIEW_REQUIRED",
  "NOT_EVALUATED",
] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export interface IIndividualRuleResult {
  ruleId: string;
  ruleVersion: number;
  ruleName: string;
  verificationStatus: RuleVerificationStatus;
  sourceDocument: string;
  sourceSection?: string | null;
  status: CheckStatus;
  expectedCondition: string;
  actualObservedCondition: string;
  evidenceEventIds: Types.ObjectId[];
  evidenceTimestamps: Array<{ start: number; end: number }>;
  explanation: string;
  reasonForReview?: string | null;
}

export interface IComplianceResult extends Document {
  transactionId: Types.ObjectId;
  recordingId: Types.ObjectId;
  scenarioId?: ScenarioId | null;
  attemptNumber: number;
  ruleSetVersion: string;
  applicableRuleIds: string[];
  overallStatus: ComplianceStatus;
  individualRuleResults: IIndividualRuleResult[];
  passedChecks: number;
  failedChecks: number;
  reviewRequiredChecks: number;
  missingEvidence: string[];
  contradictoryEvidence: string[];
  limitations: string[];
  evaluationSummary: string;
  evaluatedAt: Date;
  evaluatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const individualResultSchema = new Schema<IIndividualRuleResult>(
  {
    ruleId: { type: String, required: true },
    ruleVersion: { type: Number, required: true },
    ruleName: { type: String, required: true },
    verificationStatus: {
      type: String,
      enum: RULE_VERIFICATION_STATUSES,
      required: true,
    },
    sourceDocument: { type: String, required: true },
    sourceSection: { type: String, default: null },
    status: { type: String, enum: CHECK_STATUSES, required: true },
    expectedCondition: { type: String, required: true },
    actualObservedCondition: { type: String, required: true },
    evidenceEventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "OperationalEvent" }],
      default: [],
    },
    evidenceTimestamps: {
      type: [{ start: Number, end: Number }],
      default: [],
      _id: false,
    },
    explanation: { type: String, required: true },
    reasonForReview: { type: String, default: null },
  },
  { _id: false }
);

const complianceResultSchema = new Schema<IComplianceResult>(
  {
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      required: true,
      index: true,
    },
    recordingId: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
      index: true,
    },
    scenarioId: { type: String, enum: [...SCENARIO_IDS, null], default: null },
    attemptNumber: { type: Number, required: true, min: 1 },
    ruleSetVersion: { type: String, required: true },
    applicableRuleIds: { type: [String], default: [] },
    overallStatus: {
      type: String,
      enum: COMPLIANCE_STATUSES,
      required: true,
      index: true,
    },
    individualRuleResults: { type: [individualResultSchema], default: [] },
    passedChecks: { type: Number, default: 0 },
    failedChecks: { type: Number, default: 0 },
    reviewRequiredChecks: { type: Number, default: 0 },
    missingEvidence: { type: [String], default: [] },
    contradictoryEvidence: { type: [String], default: [] },
    limitations: { type: [String], default: [] },
    evaluationSummary: { type: String, required: true },
    evaluatedAt: { type: Date, default: Date.now },
    evaluatedBy: { type: String, default: "deterministic-rule-engine-v1" },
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

complianceResultSchema.index({ transactionId: 1, attemptNumber: -1 });
complianceResultSchema.index({ evaluatedAt: -1 });

export const ComplianceResult = mongoose.model<IComplianceResult>(
  "ComplianceResult",
  complianceResultSchema
);
