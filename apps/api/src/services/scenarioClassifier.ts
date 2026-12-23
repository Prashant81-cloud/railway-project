import type { Types } from "mongoose";
import {
  SCENARIO_DEFINITION_MAP,
  SCENARIO_DEFINITION_SOURCE,
  SCENARIO_DEFINITION_VERSION,
  type ScenarioId,
} from "../config/scenarioDefinitions";
import type {
  ClassificationStatus,
  IAlternativeScenario,
  IClassificationEvidenceRef,
} from "../models/ScenarioClassification";

export interface ClassifiableEvent {
  _id: Types.ObjectId;
  eventType: string;
  speakerRole: "SM" | "GK" | "UNKNOWN";
  timestamp: { start: number; end: number };
  evidenceText: string;
}

export interface ClassifyTransactionInput {
  events: ClassifiableEvent[];
  primaryTrainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  gateNormalState?: "NORMALLY_OPEN" | "NORMALLY_CLOSED" | null;
  priorEventsOnSameGate?: ClassifiableEvent[];
}

export interface ClassificationOutput {
  scenarioId: ScenarioId | null;
  scenarioName: string | null;
  classificationStatus: ClassificationStatus;
  confidence: number | null;
  supportingEventIds: Types.ObjectId[];
  supportingEvidence: IClassificationEvidenceRef[];
  missingEvidence: string[];
  contradictoryEvidence: string[];
  alternativeScenarios: IAlternativeScenario[];
  reasoningSummary: string;
  scenarioDefinitionVersion: string;
  scenarioDefinitionSource: string;
  classificationMethod: string;
}

function makeEvidence(ev: ClassifiableEvent, reason: string): IClassificationEvidenceRef {
  return {
    eventId: ev._id,
    eventType: ev.eventType,
    start: ev.timestamp.start,
    end: ev.timestamp.end,
    evidenceText: ev.evidenceText,
    reason,
  };
}

/**
 * Deterministic six-scenario classifier.
 * Strictly separates scenario identification from compliance evaluation (Phase 8).
 * Never infers gate normal operating state from conversation wording, and never
 * invents missing historical events or calibrated confidence scores (confidence=null).
 */
export function classifyTransactionScenario(
  input: ClassifyTransactionInput
): ClassificationOutput {
  const sorted = [...input.events].sort(
    (a, b) => a.timestamp.start - b.timestamp.start || a.timestamp.end - b.timestamp.end
  );
  const prior = input.priorEventsOnSameGate ?? [];

  const candidates: Array<{
    scenarioId: ScenarioId;
    evidence: IClassificationEvidenceRef[];
    missing: string[];
    contradictory: string[];
    reason: string;
  }> = [];

  const prevNotPassed = sorted.filter(
    (e) => e.eventType === "PREVIOUS_TRAIN_NOT_PASSED_STATEMENT"
  );
  const cancellations = sorted.filter(
    (e) => e.eventType === "TRAIN_CANCELLATION_STATEMENT"
  );
  const recloseEvents = sorted.filter((e) =>
    ["GATE_RE_CLOSURE_INSTRUCTION", "GATE_RE_CLOSED_CONFIRMATION"].includes(e.eventType)
  );
  const openPermissions = sorted.filter(
    (e) => e.eventType === "GATE_OPENING_PERMISSION"
  );
  const openConfirmations = sorted.filter(
    (e) => e.eventType === "GATE_OPENED_CONFIRMATION"
  );
  const closureInstructions = sorted.filter(
    (e) => e.eventType === "GATE_CLOSURE_INSTRUCTION"
  );
  const closureConfirmations = sorted.filter(
    (e) => e.eventType === "GATE_CLOSED_CONFIRMATION"
  );
  const passageEvents = sorted.filter(
    (e) => e.eventType === "TRAIN_PASSAGE_STATEMENT"
  );

  // Scenario 2: Previous train has not passed
  if (prevNotPassed.length > 0) {
    const missing: string[] = [];
    if (!input.primaryTrainNumber) missing.push("Primary train number is missing.");
    if (!input.gateNumber) missing.push("LC gate number is missing.");
    const contradictory =
      passageEvents.length > 0
        ? ["Both 'previous train not passed' and 'train passage' statements exist in this transaction."]
        : [];

    candidates.push({
      scenarioId: "PREVIOUS_TRAIN_NOT_PASSED",
      evidence: prevNotPassed.map((e) =>
        makeEvidence(e, "Explicit statement that previous train has not passed.")
      ),
      missing,
      contradictory,
      reason: "Transaction contains an explicit statement that a previous train has not yet passed.",
    });
  }

  // Scenario 3: Train movement cancelled
  if (cancellations.length > 0) {
    const missing: string[] = [];
    if (!input.primaryTrainNumber) {
      missing.push("Train number for the cancelled movement is missing.");
    }
    const contradictory =
      passageEvents.length > 0
        ? ["Transaction contains both cancellation and train passage statements."]
        : [];

    candidates.push({
      scenarioId: "TRAIN_MOVEMENT_CANCELLED",
      evidence: cancellations.map((e) =>
        makeEvidence(
          e,
          "Explicit communicated cancellation statement (not official railway record verification)."
        )
      ),
      missing,
      contradictory,
      reason: "Transaction communicates that a train movement was cancelled.",
    });
  }

  // Scenario 5: Re-closure after permitted opening
  const priorHasOpenPermission = prior.some(
    (e) => e.eventType === "GATE_OPENING_PERMISSION"
  );
  const inTxOpenBeforeClose =
    openPermissions.length > 0 &&
    closureInstructions.some((c) => c.timestamp.start > openPermissions[0].timestamp.start);

  if (recloseEvents.length > 0 || inTxOpenBeforeClose || (priorHasOpenPermission && closureInstructions.length > 0)) {
    const evidence: IClassificationEvidenceRef[] = [
      ...openPermissions.map((e) =>
        makeEvidence(e, "Earlier opening permission in the same transaction.")
      ),
      ...openConfirmations.map((e) =>
        makeEvidence(e, "Gate opened confirmation in the same transaction.")
      ),
      ...recloseEvents.map((e) =>
        makeEvidence(e, "Explicit re-closure instruction or confirmation.")
      ),
      ...(inTxOpenBeforeClose || priorHasOpenPermission
        ? closureInstructions.map((e) =>
            makeEvidence(e, "Subsequent closure instruction after permitted opening.")
          )
        : []),
    ];

    const missing: string[] = [];
    if (recloseEvents.length > 0 && openPermissions.length === 0 && !priorHasOpenPermission) {
      missing.push(
        "Earlier opening permission event is missing from available transaction history (possible partial recording)."
      );
    }
    if (!input.gateNumber) missing.push("LC gate number is missing.");

    candidates.push({
      scenarioId: "RECLOSURE_AFTER_PERMITTED_OPENING",
      evidence,
      missing,
      contradictory: [],
      reason:
        openPermissions.length > 0 || priorHasOpenPermission
          ? "Opening permission was followed by a re-closure/closure instruction on the same gate."
          : "Explicit re-closure language detected, though prior opening permission is absent.",
    });
  }

  // Scenario 6: Permission to open gate
  if (openPermissions.length > 0 && !inTxOpenBeforeClose) {
    const missing: string[] = [];
    if (!input.gateNumber) missing.push("LC gate number is missing.");
    candidates.push({
      scenarioId: "PERMISSION_TO_OPEN_GATE",
      evidence: [
        ...openPermissions.map((e) =>
          makeEvidence(e, "Explicit permission to open the gate communicated.")
        ),
        ...openConfirmations.map((e) =>
          makeEvidence(e, "Supporting gate-opened confirmation (distinct from permission).")
        ),
      ],
      missing,
      contradictory: [],
      reason: "Transaction communicates permission to open the LC gate.",
    });
  }

  // Scenarios 1 & 4: Closure-related — REQUIRE verified gateNormalState!
  const hasClosureEvents =
    closureInstructions.length > 0 || closureConfirmations.length > 0;
  const skipNormalClosureBecauseReclose = candidates.some(
    (c) => c.scenarioId === "RECLOSURE_AFTER_PERMITTED_OPENING"
  );

  if (hasClosureEvents && !skipNormalClosureBecauseReclose) {
    const closureEvidence = [
      ...closureInstructions.map((e) =>
        makeEvidence(e, "Gate closure instruction communicated.")
      ),
      ...closureConfirmations.map((e) =>
        makeEvidence(e, "Gate closed confirmation communicated.")
      ),
    ];

    if (input.gateNormalState === "NORMALLY_OPEN") {
      const missing: string[] = [];
      if (closureConfirmations.length === 0) {
        missing.push("GK closure confirmation event is missing.");
      }
      if (!input.primaryTrainNumber) missing.push("Train number is missing.");
      if (!input.gateNumber) missing.push("LC gate number is missing.");
      candidates.push({
        scenarioId: "NORMAL_CLOSURE_NORMALLY_OPEN",
        evidence: closureEvidence,
        missing,
        contradictory: [],
        reason:
          "Verified gate normal state is NORMALLY_OPEN and closure communication events are present.",
      });
    } else if (input.gateNormalState === "NORMALLY_CLOSED") {
      const missing: string[] = [];
      if (closureConfirmations.length === 0) {
        missing.push("Closure confirmation event is missing for normally-closed gate.");
      }
      if (!input.gateNumber) missing.push("LC gate number is missing.");
      candidates.push({
        scenarioId: "CLOSURE_CONFIRMATION_NORMALLY_CLOSED",
        evidence: closureEvidence,
        missing,
        contradictory: [],
        reason:
          "Verified gate normal state is NORMALLY_CLOSED and closure confirmation communication is present.",
      });
    } else if (candidates.length === 0) {
      // Closure events exist, NO verified gateNormalState -> NEVER guess!
      return {
        scenarioId: null,
        scenarioName: null,
        classificationStatus: "INSUFFICIENT_EVIDENCE",
        confidence: null,
        supportingEventIds: closureEvidence.map((e) => e.eventId),
        supportingEvidence: closureEvidence,
        missingEvidence: [
          "Verified gate normal operating state (NORMALLY_OPEN or NORMALLY_CLOSED) is required to distinguish Scenario 1 from Scenario 4.",
        ],
        contradictoryEvidence: [],
        alternativeScenarios: [
          {
            scenarioId: "NORMAL_CLOSURE_NORMALLY_OPEN",
            scenarioName: SCENARIO_DEFINITION_MAP.get("NORMAL_CLOSURE_NORMALLY_OPEN")!.scenarioName,
            reason: "Plausible if gate is verified as normally open.",
          },
          {
            scenarioId: "CLOSURE_CONFIRMATION_NORMALLY_CLOSED",
            scenarioName: SCENARIO_DEFINITION_MAP.get("CLOSURE_CONFIRMATION_NORMALLY_CLOSED")!.scenarioName,
            reason: "Plausible if gate is verified as normally closed.",
          },
        ],
        reasoningSummary:
          "Closure communication events are present, but verified gate normal operating state is unavailable. Cannot distinguish normally-open closure from normally-closed confirmation without guessing.",
        scenarioDefinitionVersion: SCENARIO_DEFINITION_VERSION,
        scenarioDefinitionSource: SCENARIO_DEFINITION_SOURCE,
        classificationMethod: "deterministic-scenario-v1",
      };
    }
  }

  // Only GATE_OPENED_CONFIRMATION without explicit permission
  if (candidates.length === 0 && openConfirmations.length > 0) {
    return {
      scenarioId: null,
      scenarioName: null,
      classificationStatus: "INSUFFICIENT_EVIDENCE",
      confidence: null,
      supportingEventIds: openConfirmations.map((e) => e._id),
      supportingEvidence: openConfirmations.map((e) =>
        makeEvidence(e, "Gate opened confirmation without an opening permission event.")
      ),
      missingEvidence: [
        "Explicit GATE_OPENING_PERMISSION event is missing; cannot equate gate-opened confirmation with opening permission.",
      ],
      contradictoryEvidence: [],
      alternativeScenarios: [
        {
          scenarioId: "PERMISSION_TO_OPEN_GATE",
          scenarioName: SCENARIO_DEFINITION_MAP.get("PERMISSION_TO_OPEN_GATE")!.scenarioName,
          reason: "Plausible if earlier opening permission occurred outside this recording.",
        },
      ],
      reasoningSummary:
        "Transaction records gate-opened confirmation without an explicit opening permission statement.",
      scenarioDefinitionVersion: SCENARIO_DEFINITION_VERSION,
      scenarioDefinitionSource: SCENARIO_DEFINITION_SOURCE,
      classificationMethod: "deterministic-scenario-v1",
    };
  }

  if (candidates.length === 0) {
    return {
      scenarioId: null,
      scenarioName: null,
      classificationStatus: "UNCLASSIFIED",
      confidence: null,
      supportingEventIds: [],
      supportingEvidence: [],
      missingEvidence: [
        "No defining event pattern matched any of the six configured scenarios.",
      ],
      contradictoryEvidence: [],
      alternativeScenarios: [],
      reasoningSummary:
        "Transaction events do not match any of the six provisional railway operating scenarios.",
      scenarioDefinitionVersion: SCENARIO_DEFINITION_VERSION,
      scenarioDefinitionSource: SCENARIO_DEFINITION_SOURCE,
      classificationMethod: "deterministic-scenario-v1",
    };
  }

  if (candidates.length > 1) {
    return {
      scenarioId: null,
      scenarioName: null,
      classificationStatus: "AMBIGUOUS",
      confidence: null,
      supportingEventIds: candidates.flatMap((c) => c.evidence.map((e) => e.eventId)),
      supportingEvidence: candidates.flatMap((c) => c.evidence),
      missingEvidence: candidates.flatMap((c) => c.missing),
      contradictoryEvidence: candidates.flatMap((c) => c.contradictory),
      alternativeScenarios: candidates.map((c) => ({
        scenarioId: c.scenarioId,
        scenarioName: SCENARIO_DEFINITION_MAP.get(c.scenarioId)!.scenarioName,
        reason: c.reason,
      })),
      reasoningSummary: `Multiple scenarios (${candidates.length}) are plausible based on the events in this transaction. Human review is required.`,
      scenarioDefinitionVersion: SCENARIO_DEFINITION_VERSION,
      scenarioDefinitionSource: SCENARIO_DEFINITION_SOURCE,
      classificationMethod: "deterministic-scenario-v1",
    };
  }

  const winner = candidates[0];
  const def = SCENARIO_DEFINITION_MAP.get(winner.scenarioId)!;
  const status: ClassificationStatus =
    winner.contradictory.length > 0 || winner.missing.length > 0
      ? "NEEDS_REVIEW"
      : "CLASSIFIED";

  return {
    scenarioId: winner.scenarioId,
    scenarioName: def.scenarioName,
    classificationStatus: status,
    confidence: null,
    supportingEventIds: winner.evidence.map((e) => e.eventId),
    supportingEvidence: winner.evidence,
    missingEvidence: winner.missing,
    contradictoryEvidence: winner.contradictory,
    alternativeScenarios: [],
    reasoningSummary: winner.reason,
    scenarioDefinitionVersion: def.version,
    scenarioDefinitionSource: def.source,
    classificationMethod: "deterministic-scenario-v1",
  };
}
