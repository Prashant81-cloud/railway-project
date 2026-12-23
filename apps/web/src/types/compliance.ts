import type { ScenarioId } from "./scenario";

export type RuleVerificationStatus = "VERIFIED" | "PROVISIONAL" | "INACTIVE";

export type ComplianceStatus =
  | "COMPLIANT"
  | "POTENTIAL_DEVIATION"
  | "REVIEW_REQUIRED"
  | "INSUFFICIENT_EVIDENCE"
  | "NOT_EVALUATED";

export type CheckStatus =
  | "PASS"
  | "FAIL"
  | "REVIEW_REQUIRED"
  | "NOT_EVALUATED";

export interface RailwayRuleRecord {
  _id: string;
  ruleId: string;
  version: number;
  ruleName: string;
  description?: string | null;
  scenarioId: ScenarioId;
  sourceDocument: string;
  sourceVersion?: string | null;
  sourceSection?: string | null;
  sourcePage?: string | null;
  sourceUrl?: string | null;
  sourceAuthority?: string | null;
  sourceExcerpt?: string | null;
  verificationNotes?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  verificationStatus: RuleVerificationStatus;
  enabled: boolean;
  requiredEvents: Array<{ eventType: string; description?: string | null }>;
  requiredSequence: Array<{
    fromEventType: string;
    toEventType: string;
    description?: string | null;
  }>;
  roleRequirements: Array<{ eventType: string; expectedRole: "SM" | "GK" }>;
  pnRequirements?: {
    requireMasterPN?: boolean;
    requireGatePN?: boolean;
    requireEquality?: boolean;
  } | null;
  timingRequirements: Array<{
    fromEventType: string;
    toEventType: string;
    minSeconds?: number | null;
    maxSeconds?: number | null;
  }>;
  createdAt: string;
}

export interface IndividualRuleResult {
  ruleId: string;
  ruleVersion: number;
  ruleName: string;
  verificationStatus: RuleVerificationStatus;
  sourceDocument: string;
  sourceSection?: string | null;
  status: CheckStatus;
  expectedCondition: string;
  actualObservedCondition: string;
  evidenceTimestamps: Array<{ start: number; end: number }>;
  explanation: string;
  reasonForReview?: string | null;
}

export interface ComplianceResultRecord {
  _id: string;
  transactionId: string;
  recordingId: string;
  scenarioId?: ScenarioId | null;
  attemptNumber: number;
  ruleSetVersion: string;
  applicableRuleIds: string[];
  overallStatus: ComplianceStatus;
  individualRuleResults: IndividualRuleResult[];
  passedChecks: number;
  failedChecks: number;
  reviewRequiredChecks: number;
  missingEvidence: string[];
  contradictoryEvidence: string[];
  limitations: string[];
  evaluationSummary: string;
  evaluatedAt: string;
}
