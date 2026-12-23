import type { Types } from "mongoose";
import type { ScenarioId } from "../config/scenarioDefinitions";
import type {
  CheckStatus,
  ComplianceStatus,
  IIndividualRuleResult,
} from "../models/ComplianceResult";
import type { IRailwayRule, RuleVerificationStatus } from "../models/RailwayRule";

export interface EvaluableEvent {
  _id: Types.ObjectId;
  eventType: string;
  speakerRole: "SM" | "GK" | "UNKNOWN";
  entities: {
    trainNumber?: string | null;
    gateNumber?: string | null;
    direction?: "UP" | "DN" | null;
    masterPN?: string | null;
    gatePN?: string | null;
  };
  timestamp: { start: number; end: number };
  evidenceText: string;
}

export interface EvaluableRule {
  ruleId: string;
  version: number;
  ruleName: string;
  scenarioId: ScenarioId;
  sourceDocument: string;
  sourceSection?: string | null;
  effectiveFrom?: Date | null;
  effectiveUntil?: Date | null;
  applicableZones: string[];
  applicableDivisions: string[];
  applicableStations: string[];
  applicableGateConfigurations: Array<"NORMALLY_OPEN" | "NORMALLY_CLOSED">;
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
    masterPnExpectedRole?: "SM" | "GK" | null;
    gatePnExpectedRole?: "SM" | "GK" | null;
    requireMasterBeforeGate?: boolean;
    description?: string | null;
  } | null;
  entityRequirements?: Array<{
    eventType: string;
    entity: "trainNumber" | "gateNumber" | "direction";
    description?: string | null;
  }>;
  timingRequirements: Array<{
    fromEventType: string;
    toEventType: string;
    fromEventFilter?: "ANY" | "MASTER_PN" | "GATE_PN" | null;
    toEventFilter?: "ANY" | "MASTER_PN" | "GATE_PN" | null;
    minSeconds?: number | null;
    maxSeconds?: number | null;
    description?: string | null;
  }>;
  verificationStatus: RuleVerificationStatus;
  enabled: boolean;
}

export interface ComplianceEvaluationInput {
  scenarioId?: ScenarioId | null;
  classificationStatus: string;
  transactionStatus: string;
  events: EvaluableEvent[];
  rules: Array<EvaluableRule | IRailwayRule>;
  railwayZone?: string | null;
  railwayDivision?: string | null;
  stationCode?: string | null;
  gateNormalState?: "NORMALLY_OPEN" | "NORMALLY_CLOSED" | null;
  evaluationDate?: Date;
}

export interface ComplianceEvaluationOutput {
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
}

const STANDARD_LIMITATIONS = [
  "Audio analysis establishes what was communicated, not physical gate position, official train cancellation, or external PN authenticity.",
  "POTENTIAL_DEVIATION findings are decision-support flags and not final disciplinary or legal determinations.",
];

export function filterApplicableRules(
  rules: Array<EvaluableRule | IRailwayRule>,
  input: Pick<
    ComplianceEvaluationInput,
    "scenarioId" | "railwayZone" | "railwayDivision" | "stationCode" | "gateNormalState" | "evaluationDate"
  >
): EvaluableRule[] {
  if (!input.scenarioId) return [];
  const evalTime = (input.evaluationDate ?? new Date()).getTime();

  return rules.filter((r) => {
    if (!r.enabled || r.verificationStatus === "INACTIVE") return false;
    if (r.scenarioId !== input.scenarioId) return false;
    if (r.effectiveFrom && new Date(r.effectiveFrom).getTime() > evalTime) return false;
    if (r.effectiveUntil && new Date(r.effectiveUntil).getTime() < evalTime) return false;

    if (
      r.applicableZones.length > 0 &&
      (!input.railwayZone || !r.applicableZones.includes(input.railwayZone))
    ) {
      return false;
    }
    if (
      r.applicableDivisions.length > 0 &&
      (!input.railwayDivision || !r.applicableDivisions.includes(input.railwayDivision))
    ) {
      return false;
    }
    if (
      r.applicableStations.length > 0 &&
      (!input.stationCode || !r.applicableStations.includes(input.stationCode))
    ) {
      return false;
    }
    if (
      r.applicableGateConfigurations.length > 0 &&
      (!input.gateNormalState ||
        !r.applicableGateConfigurations.includes(input.gateNormalState))
    ) {
      return false;
    }
    return true;
  });
}

function makeCheck(
  rule: EvaluableRule,
  status: CheckStatus,
  expectedCondition: string,
  actualObservedCondition: string,
  matchedEvents: EvaluableEvent[],
  explanation: string,
  reasonForReview?: string | null
): IIndividualRuleResult {
  // CRITICAL: Provisional rules MUST NEVER produce a definitive PASS or FAIL verdict!
  let finalStatus: CheckStatus = status;
  let finalReason = reasonForReview ?? null;
  if (rule.verificationStatus === "PROVISIONAL" && (status === "PASS" || status === "FAIL")) {
    finalStatus = "REVIEW_REQUIRED";
    finalReason =
      "Rule is PROVISIONAL (not yet verified against official railway documentation); cannot issue a definitive compliance verdict.";
  }

  return {
    ruleId: rule.ruleId,
    ruleVersion: rule.version,
    ruleName: rule.ruleName,
    verificationStatus: rule.verificationStatus,
    sourceDocument: rule.sourceDocument,
    sourceSection: rule.sourceSection ?? null,
    status: finalStatus,
    expectedCondition,
    actualObservedCondition,
    evidenceEventIds: matchedEvents.map((e) => e._id),
    evidenceTimestamps: matchedEvents.map((e) => ({
      start: e.timestamp.start,
      end: e.timestamp.end,
    })),
    explanation,
    reasonForReview: finalReason,
  };
}

/**
 * Deterministic Railway Compliance Rule Engine.
 * Evaluates only explicit, configurable conditions — never uses an LLM.
 * Never produces COMPLIANT or POTENTIAL_DEVIATION without VERIFIED applicable rules.
 */
export function evaluateTransactionCompliance(
  input: ComplianceEvaluationInput
): ComplianceEvaluationOutput {
  const limitations = [...STANDARD_LIMITATIONS];
  const missingEvidence: string[] = [];
  const contradictoryEvidence: string[] = [];

  if (
    !input.scenarioId ||
    input.classificationStatus === "AMBIGUOUS" ||
    input.classificationStatus === "INSUFFICIENT_EVIDENCE" ||
    input.classificationStatus === "UNCLASSIFIED"
  ) {
    return {
      ruleSetVersion: "none",
      applicableRuleIds: [],
      overallStatus: "NOT_EVALUATED",
      individualRuleResults: [],
      passedChecks: 0,
      failedChecks: 0,
      reviewRequiredChecks: 0,
      missingEvidence: [
        "Transaction does not have a resolved scenario classification eligible for compliance evaluation.",
      ],
      contradictoryEvidence: [],
      limitations,
      evaluationSummary: `Compliance evaluation skipped: scenario status is ${input.classificationStatus}.`,
    };
  }

  const applicable = filterApplicableRules(input.rules, input);
  const verifiedRules = applicable.filter((r) => r.verificationStatus === "VERIFIED");

  if (applicable.length === 0) {
    return {
      ruleSetVersion: "none",
      applicableRuleIds: [],
      overallStatus: "NOT_EVALUATED",
      individualRuleResults: [],
      passedChecks: 0,
      failedChecks: 0,
      reviewRequiredChecks: 0,
      missingEvidence: [
        `No enabled applicable railway rules found for scenario '${input.scenarioId}'.`,
      ],
      contradictoryEvidence: [],
      limitations,
      evaluationSummary:
        "No applicable VERIFIED or PROVISIONAL railway rules are configured for this scenario.",
    };
  }

  const events = [...input.events].sort(
    (a, b) => a.timestamp.start - b.timestamp.start || a.timestamp.end - b.timestamp.end
  );
  const isIncompleteTx = input.transactionStatus !== "RECONSTRUCTED";
  const results: IIndividualRuleResult[] = [];

  for (const rule of applicable) {
    // A. Required communication events
    for (const reqEv of rule.requiredEvents) {
      const matched = events.filter((e) => e.eventType === reqEv.eventType);
      if (matched.length > 0) {
        results.push(
          makeCheck(
            rule,
            "PASS",
            `Required event present: ${reqEv.eventType}`,
            `Observed ${matched.length} matching event(s).`,
            matched,
            `Required communication event '${reqEv.eventType}' was found in the transaction.`
          )
        );
      } else if (isIncompleteTx) {
        missingEvidence.push(`Event '${reqEv.eventType}' not detected in incomplete transaction.`);
        results.push(
          makeCheck(
            rule,
            "REVIEW_REQUIRED",
            `Required event present: ${reqEv.eventType}`,
            "Event not detected in transaction.",
            [],
            `Required event '${reqEv.eventType}' is absent, but transaction status is '${input.transactionStatus}'.`,
            "Cannot declare a deviation from an incomplete or ambiguous recording."
          )
        );
      } else {
        missingEvidence.push(`Required event '${reqEv.eventType}' missing.`);
        results.push(
          makeCheck(
            rule,
            "FAIL",
            `Required event present: ${reqEv.eventType}`,
            "Event absent in reconstructed transaction.",
            [],
            `Required event '${reqEv.eventType}' was not communicated in this transaction.`
          )
        );
      }
    }

    // B. Sequence order validation (uses timestamps, never DB insertion order)
    for (const seq of rule.requiredSequence) {
      const fromEv = events.find((e) => e.eventType === seq.fromEventType);
      const toEv = events.find((e) => e.eventType === seq.toEventType);
      if (!fromEv || !toEv) {
        results.push(
          makeCheck(
            rule,
            "REVIEW_REQUIRED",
            `Order: ${seq.fromEventType} before ${seq.toEventType}`,
            "One or both events missing.",
            [fromEv, toEv].filter(Boolean) as EvaluableEvent[],
            "Cannot evaluate event ordering without both events present.",
            "Missing event(s) required for sequence verification."
          )
        );
      } else if (fromEv.timestamp.start <= toEv.timestamp.start) {
        results.push(
          makeCheck(
            rule,
            "PASS",
            `Order: ${seq.fromEventType} before ${seq.toEventType}`,
            `${fromEv.timestamp.start}s <= ${toEv.timestamp.start}s`,
            [fromEv, toEv],
            `Events occurred in the prescribed chronological order.`
          )
        );
      } else {
        contradictoryEvidence.push(
          `Sequence reversal: ${seq.toEventType} (${toEv.timestamp.start}s) occurred before ${seq.fromEventType} (${fromEv.timestamp.start}s).`
        );
        results.push(
          makeCheck(
            rule,
            "FAIL",
            `Order: ${seq.fromEventType} before ${seq.toEventType}`,
            `${seq.fromEventType} at ${fromEv.timestamp.start}s; ${seq.toEventType} at ${toEv.timestamp.start}s`,
            [fromEv, toEv],
            `Events occurred out of the prescribed chronological order.`
          )
        );
      }
    }

    // C. Speaker role validation
    for (const roleReq of rule.roleRequirements) {
      const matched = events.filter((e) => e.eventType === roleReq.eventType);
      if (matched.length === 0) continue;

      const unknownRoles = matched.filter((e) => e.speakerRole === "UNKNOWN");
      const wrongRoles = matched.filter(
        (e) => e.speakerRole !== "UNKNOWN" && e.speakerRole !== roleReq.expectedRole
      );

      if (wrongRoles.length > 0) {
        results.push(
          makeCheck(
            rule,
            "FAIL",
            `${roleReq.eventType} spoken by ${roleReq.expectedRole}`,
            `Observed role: ${wrongRoles.map((e) => e.speakerRole).join(", ")}`,
            wrongRoles,
            `Required role mismatch for '${roleReq.eventType}'.`
          )
        );
      } else if (unknownRoles.length > 0) {
        results.push(
          makeCheck(
            rule,
            "REVIEW_REQUIRED",
            `${roleReq.eventType} spoken by ${roleReq.expectedRole}`,
            "Speaker role is UNKNOWN.",
            unknownRoles,
            `Speaker identity could not be established for '${roleReq.eventType}'.`,
            "Role verification requires human review or diarization metadata."
          )
        );
      } else {
        results.push(
          makeCheck(
            rule,
            "PASS",
            `${roleReq.eventType} spoken by ${roleReq.expectedRole}`,
            `Observed role: ${roleReq.expectedRole}`,
            matched,
            `Prescribed speaker role matched.`
          )
        );
      }
    }

    // C2. Entity requirements on specific events (e.g. train number & direction in SM advice)
    for (const entReq of rule.entityRequirements ?? []) {
      const matched = events.filter((e) => e.eventType === entReq.eventType);
      if (matched.length === 0) continue; // absence handled by requiredEvents
      const withEntity = matched.filter((e) => Boolean(e.entities[entReq.entity]));
      if (withEntity.length > 0) {
        results.push(
          makeCheck(
            rule,
            "PASS",
            `${entReq.eventType} communicates ${entReq.entity}`,
            `Observed ${entReq.entity} = ${withEntity.map((e) => e.entities[entReq.entity]).join(", ")}`,
            withEntity,
            `Required particular '${entReq.entity}' was communicated in '${entReq.eventType}'.`
          )
        );
      } else {
        // Not extracted ≠ not spoken: ASR/extraction may have missed it.
        results.push(
          makeCheck(
            rule,
            "REVIEW_REQUIRED",
            `${entReq.eventType} communicates ${entReq.entity}`,
            `${entReq.entity} not extracted from the event evidence.`,
            matched,
            `Required particular '${entReq.entity}' was not detected in '${entReq.eventType}'.`,
            "A missing extracted value may be an ASR/extraction miss; verify against the audio before treating it as a deviation."
          )
        );
      }
    }

    // D. Optional PN requirements (strictly per verified rule!)
    if (rule.pnRequirements) {
      const masterPnEvents = events.filter((e) => Boolean(e.entities.masterPN));
      const gatePnEvents = events.filter((e) => Boolean(e.entities.gatePN));
      const masterVals = [...new Set(masterPnEvents.map((e) => e.entities.masterPN!))];
      const gateVals = [...new Set(gatePnEvents.map((e) => e.entities.gatePN!))];

      if (rule.pnRequirements.requireMasterPN && masterVals.length === 0) {
        results.push(
          makeCheck(
            rule,
            isIncompleteTx ? "REVIEW_REQUIRED" : "FAIL",
            "Master PN communicated",
            "No Master PN extracted.",
            [],
            "Applicable rule requires Master PN communication.",
            isIncompleteTx ? "Transaction is incomplete." : null
          )
        );
      }

      if (rule.pnRequirements.requireGatePN && gateVals.length === 0) {
        results.push(
          makeCheck(
            rule,
            isIncompleteTx ? "REVIEW_REQUIRED" : "FAIL",
            "Gate PN communicated",
            "No Gate PN extracted.",
            [],
            "Applicable rule requires Gate PN communication.",
            isIncompleteTx ? "Transaction is incomplete." : null
          )
        );
      }

      if (rule.pnRequirements.requireEquality && masterVals.length > 0 && gateVals.length > 0) {
        if (masterVals.length === 1 && gateVals.length === 1 && masterVals[0] === gateVals[0]) {
          results.push(
            makeCheck(
              rule,
              "PASS",
              "Master PN equals Gate PN",
              `Master PN=${masterVals[0]}, Gate PN=${gateVals[0]}`,
              [...masterPnEvents, ...gatePnEvents],
              "Communicated Master PN and Gate PN values match."
            )
          );
        } else {
          contradictoryEvidence.push(
            `PN mismatch: Master PN=[${masterVals.join(", ")}] vs Gate PN=[${gateVals.join(", ")}].`
          );
          results.push(
            makeCheck(
              rule,
              "FAIL",
              "Master PN equals Gate PN",
              `Master PN=[${masterVals.join(", ")}], Gate PN=[${gateVals.join(", ")}]`,
              [...masterPnEvents, ...gatePnEvents],
              "Communicated Master PN and Gate PN do not match."
            )
          );
        }
      }
      // PN communicated by the prescribed role
      const pnRoleChecks: Array<{
        label: string;
        evs: EvaluableEvent[];
        expected?: "SM" | "GK" | null;
      }> = [
        { label: "Master PN", evs: masterPnEvents, expected: rule.pnRequirements.masterPnExpectedRole },
        { label: "Gate PN", evs: gatePnEvents, expected: rule.pnRequirements.gatePnExpectedRole },
      ];
      for (const chk of pnRoleChecks) {
        if (!chk.expected || chk.evs.length === 0) continue;
        const wrong = chk.evs.filter((e) => e.speakerRole !== "UNKNOWN" && e.speakerRole !== chk.expected);
        const unknown = chk.evs.filter((e) => e.speakerRole === "UNKNOWN");
        if (wrong.length > 0) {
          results.push(
            makeCheck(rule, "FAIL", `${chk.label} communicated by ${chk.expected}`,
              `Observed role: ${wrong.map((e) => e.speakerRole).join(", ")}`, wrong,
              `${chk.label} was communicated by a different role than prescribed.`)
          );
        } else if (unknown.length > 0) {
          results.push(
            makeCheck(rule, "REVIEW_REQUIRED", `${chk.label} communicated by ${chk.expected}`,
              "Speaker role is UNKNOWN.", unknown,
              `Could not establish who communicated the ${chk.label}.`,
              "Role verification requires diarization/role assignment or human review.")
          );
        } else {
          results.push(
            makeCheck(rule, "PASS", `${chk.label} communicated by ${chk.expected}`,
              `Observed role: ${chk.expected}`, chk.evs,
              `${chk.label} was communicated by the prescribed role.`)
          );
        }
      }

      // Order: SM's PN before GK's PN
      if (rule.pnRequirements.requireMasterBeforeGate && masterPnEvents.length > 0 && gatePnEvents.length > 0) {
        const firstMaster = masterPnEvents[0];
        const firstGate = gatePnEvents[0];
        if (firstMaster.timestamp.start <= firstGate.timestamp.start) {
          results.push(
            makeCheck(rule, "PASS", "Master PN communicated before Gate PN",
              `Master PN at ${firstMaster.timestamp.start}s; Gate PN at ${firstGate.timestamp.start}s`,
              [firstMaster, firstGate], "Private Numbers were exchanged in the prescribed order.")
          );
        } else {
          contradictoryEvidence.push(
            `Gate PN (${firstGate.timestamp.start}s) communicated before Master PN (${firstMaster.timestamp.start}s).`
          );
          results.push(
            makeCheck(rule, "FAIL", "Master PN communicated before Gate PN",
              `Gate PN at ${firstGate.timestamp.start}s preceded Master PN at ${firstMaster.timestamp.start}s`,
              [firstMaster, firstGate], "Private Numbers were exchanged out of the prescribed order.")
          );
        }
      }
    }

    // E. Optional timing requirements (strictly per verified rule; no universal threshold!)
    for (const timing of rule.timingRequirements) {
      const matchAnchor = (
        ev: EvaluableEvent,
        eventType: string,
        filter?: "ANY" | "MASTER_PN" | "GATE_PN" | null
      ) => {
        if (ev.eventType !== eventType) return false;
        if (filter === "MASTER_PN") return Boolean(ev.entities.masterPN);
        if (filter === "GATE_PN") return Boolean(ev.entities.gatePN);
        return true;
      };

      const fromEv = events.find((e) =>
        matchAnchor(e, timing.fromEventType, timing.fromEventFilter)
      );
      const toEv = events.find((e) =>
        matchAnchor(e, timing.toEventType, timing.toEventFilter)
      );
      const fromLabel =
        timing.fromEventFilter && timing.fromEventFilter !== "ANY"
          ? timing.fromEventFilter
          : timing.fromEventType;
      const toLabel =
        timing.toEventFilter && timing.toEventFilter !== "ANY"
          ? timing.toEventFilter
          : timing.toEventType;

      if (!fromEv || !toEv) {
        results.push(
          makeCheck(
            rule,
            "REVIEW_REQUIRED",
            `Timing ${fromLabel} -> ${toLabel}`,
            "One or both anchor events missing.",
            [fromEv, toEv].filter(Boolean) as EvaluableEvent[],
            "Cannot compute elapsed timing without both prescribed anchor events.",
            "Missing anchor event(s)."
          )
        );
        continue;
      }

      const elapsed = Number((toEv.timestamp.start - fromEv.timestamp.start).toFixed(2));
      const tooEarly =
        timing.minSeconds != null && elapsed < timing.minSeconds;
      const tooLate =
        timing.maxSeconds != null && elapsed > timing.maxSeconds;
      const bounds = `[${timing.minSeconds ?? "0"}s .. ${timing.maxSeconds ?? "∞"}s]`;

      if (tooEarly || tooLate) {
        results.push(
          makeCheck(
            rule,
            "FAIL",
            `Elapsed time (${fromLabel} -> ${toLabel}) within ${bounds}`,
            `Observed ${elapsed}s (${fromEv.timestamp.start}s -> ${toEv.timestamp.start}s)`,
            [fromEv, toEv],
            `Elapsed time between prescribed events fell outside ${bounds}.`
          )
        );
      } else {
        results.push(
          makeCheck(
            rule,
            "PASS",
            `Elapsed time (${fromLabel} -> ${toLabel}) within ${bounds}`,
            `Observed ${elapsed}s (${fromEv.timestamp.start}s -> ${toEv.timestamp.start}s)`,
            [fromEv, toEv],
            `Elapsed time satisfied configured rule bounds ${bounds}.`
          )
        );
      }
    }
  }

  const passedChecks = results.filter((r) => r.status === "PASS").length;
  const failedChecks = results.filter((r) => r.status === "FAIL").length;
  const reviewRequiredChecks = results.filter(
    (r) => r.status === "REVIEW_REQUIRED"
  ).length;

  let overallStatus: ComplianceStatus;
  let summary: string;

  if (verifiedRules.length === 0) {
    overallStatus = "REVIEW_REQUIRED";
    summary =
      "Only PROVISIONAL rules matched this scenario. Definitive compliance verdicts require VERIFIED official railway rules.";
  } else if (failedChecks > 0) {
    overallStatus = "POTENTIAL_DEVIATION";
    summary = `${failedChecks} check(s) failed against VERIFIED rule(s); ${passedChecks} passed; ${reviewRequiredChecks} require review.`;
  } else if (reviewRequiredChecks > 0) {
    overallStatus = "REVIEW_REQUIRED";
    summary = `${reviewRequiredChecks} check(s) require human review (${passedChecks} passed).`;
  } else if (passedChecks > 0) {
    overallStatus = "COMPLIANT";
    summary = `All ${passedChecks} check(s) passed against applicable VERIFIED railway rule(s).`;
  } else {
    overallStatus = "INSUFFICIENT_EVIDENCE";
    summary = "Applicable rules matched, but no check could be definitively evaluated.";
  }

  const ruleSetVersion = applicable
    .map((r) => `${r.ruleId}@v${r.version}`)
    .sort()
    .join(", ");

  return {
    ruleSetVersion,
    applicableRuleIds: [...new Set(applicable.map((r) => r.ruleId))],
    overallStatus,
    individualRuleResults: results,
    passedChecks,
    failedChecks,
    reviewRequiredChecks,
    missingEvidence,
    contradictoryEvidence,
    limitations,
    evaluationSummary: summary,
  };
}
