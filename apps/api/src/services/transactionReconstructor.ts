import type { Types } from "mongoose";
import type {
  CorrelationStrength,
  TransactionStatus,
} from "../models/Transaction";

export interface CorrelatableEvent {
  _id: Types.ObjectId;
  eventType: string;
  speakerId?: string | null;
  speakerRole: "SM" | "GK" | "UNKNOWN";
  entities: {
    trainNumber?: string | null;
    gateNumber?: string | null;
    direction?: "UP" | "DN" | null;
    masterPN?: string | null;
    gatePN?: string | null;
    stationName?: string | null;
    stationCode?: string | null;
  };
  timestamp: {
    start: number;
    end: number;
  };
  evidenceText: string;
  extractionStatus: "EXTRACTED" | "UNCERTAIN" | "NOT_FOUND" | "AMBIGUOUS";
}

export interface ReconstructedTransactionDraft {
  transactionId: string;
  transactionStatus: TransactionStatus;
  primaryTrainNumber: string | null;
  gateNumber: string | null;
  direction: "UP" | "DN" | null;
  stationName: string | null;
  stationCode: string | null;
  events: CorrelatableEvent[];
  startTime: number;
  endTime: number;
  correlationConfidence: number | null;
  correlationStrength: CorrelationStrength;
  correlationEvidence: string[];
  ambiguityReasons: string[];
}

export interface UnassignedDraft {
  event: CorrelatableEvent;
  reason: string;
}

const INSTRUCTION_CONFIRMATION_PAIRS = new Map<string, string[]>([
  ["GATE_CLOSURE_INSTRUCTION", ["GATE_CLOSED_CONFIRMATION"]],
  ["GATE_OPENING_PERMISSION", ["GATE_OPENED_CONFIRMATION"]],
  ["GATE_RE_CLOSURE_INSTRUCTION", ["GATE_RE_CLOSED_CONFIRMATION"]],
]);

const MOVEMENT_STARTERS = new Set([
  "GATE_CLOSURE_INSTRUCTION",
  "GATE_RE_CLOSURE_INSTRUCTION",
  "GATE_OPENING_PERMISSION",
  "TRAIN_CANCELLATION_STATEMENT",
  "PREVIOUS_TRAIN_NOT_PASSED_STATEMENT",
]);

function hasContextualReference(text: string): boolean {
  return /\b(that\s+train|same\s+gate|same\s+train|usi\s+train|usi\s+gate|previous\s+train|pichl[iy]\s+train)\b/i.test(
    text
  );
}

function isInstructionConfirmationPair(
  existingTypes: Set<string>,
  candidateType: string
): boolean {
  for (const [instruction, confirmations] of INSTRUCTION_CONFIRMATION_PAIRS.entries()) {
    if (existingTypes.has(instruction) && confirmations.includes(candidateType)) {
      return true;
    }
  }
  return false;
}

function strengthFromScore(score: number | null): CorrelationStrength {
  if (score === null) return "UNKNOWN";
  if (score >= 0.7) return "STRONG";
  if (score >= 0.4) return "POSSIBLE";
  return "AMBIGUOUS";
}

interface InternalGroup {
  primaryTrainNumber: string | null;
  gateNumber: string | null;
  direction: "UP" | "DN" | null;
  stationName: string | null;
  stationCode: string | null;
  events: CorrelatableEvent[];
  evidence: Set<string>;
  ambiguities: Set<string>;
  maxScore: number | null;
  isUnverifiedPn: boolean;
}

function scoreCandidate(
  group: InternalGroup,
  ev: CorrelatableEvent
): { blocked: boolean; score: number; signals: string[] } {
  // Hard anti-merge guards
  if (
    group.primaryTrainNumber &&
    ev.entities.trainNumber &&
    group.primaryTrainNumber !== ev.entities.trainNumber
  ) {
    return { blocked: true, score: 0, signals: [] };
  }
  if (
    group.gateNumber &&
    ev.entities.gateNumber &&
    group.gateNumber !== ev.entities.gateNumber
  ) {
    return { blocked: true, score: 0, signals: [] };
  }
  if (
    group.direction &&
    ev.entities.direction &&
    group.direction !== ev.entities.direction
  ) {
    return { blocked: true, score: 0, signals: [] };
  }

  let score = 0;
  const signals: string[] = [];

  if (
    group.primaryTrainNumber &&
    ev.entities.trainNumber &&
    group.primaryTrainNumber === ev.entities.trainNumber
  ) {
    score += 0.35;
    signals.push(`Exact train number match (${ev.entities.trainNumber})`);
  }

  if (
    group.gateNumber &&
    ev.entities.gateNumber &&
    group.gateNumber === ev.entities.gateNumber
  ) {
    score += 0.25;
    signals.push(`Exact gate number match (${ev.entities.gateNumber})`);
  }

  if (
    group.direction &&
    ev.entities.direction &&
    group.direction === ev.entities.direction
  ) {
    score += 0.15;
    signals.push(`Exact direction match (${ev.entities.direction})`);
  }

  const existingTypes = new Set(group.events.map((e) => e.eventType));
  if (isInstructionConfirmationPair(existingTypes, ev.eventType)) {
    score += 0.2;
    signals.push(`Instruction-confirmation sequence (${ev.eventType})`);
  }

  const lastEvent = group.events[group.events.length - 1];
  if (ev.timestamp.start >= lastEvent.timestamp.start) {
    score += 0.1;
    signals.push("Chronologically consistent sequence");
  }

  if (
    lastEvent.speakerRole !== "UNKNOWN" &&
    ev.speakerRole !== "UNKNOWN" &&
    lastEvent.speakerRole !== ev.speakerRole
  ) {
    score += 0.1;
    signals.push(`Compatible speaker turn (${lastEvent.speakerRole} -> ${ev.speakerRole})`);
  }

  if (hasContextualReference(ev.evidenceText)) {
    score += 0.1;
    signals.push("Explicit contextual reference in transcript");
  }

  return {
    blocked: false,
    score: Math.min(1, Number(score.toFixed(3))),
    signals,
  };
}

/**
 * Deterministic multi-signal transaction reconstructor.
 * Strictly operates within a single recording. Never merges conflicting
 * train numbers, gate numbers, or directions, and leaves ambiguous/unlinked
 * events explicitly UNASSIGNED rather than guessing.
 */
export function reconstructTransactionsFromEvents(
  rawEvents: CorrelatableEvent[],
  attemptNumber = 1
): {
  transactions: ReconstructedTransactionDraft[];
  unassigned: UnassignedDraft[];
} {
  const events = [...rawEvents].sort(
    (a, b) => a.timestamp.start - b.timestamp.start || a.timestamp.end - b.timestamp.end
  );

  const groups: InternalGroup[] = [];
  const unassigned: UnassignedDraft[] = [];

  for (const ev of events) {
    // Unknown or ambiguous extraction events should not be silently merged
    if (ev.eventType === "UNKNOWN") {
      unassigned.push({
        event: ev,
        reason: "Unclassified event (UNKNOWN); insufficient evidence to associate with a transaction.",
      });
      continue;
    }

    if (ev.extractionStatus === "AMBIGUOUS") {
      const isMultiGate = /multiple gate numbers|both\s+gate|\bLC[-\s]*\d+.*\bLC[-\s]*\d+/i.test(
        ev.evidenceText
      ) || /\bgate(?:s)?\s+\d+\s*(?:and|&|,|\/)\s*\d+/i.test(ev.evidenceText);
      unassigned.push({
        event: ev,
        reason: isMultiGate
          ? "[GROUP_MULTI_GATE] Simultaneous/group communication mentions multiple LC gates; gate-wise transaction & PN attribution requires human review."
          : "Event contains ambiguous extracted entities; routed for human review.",
      });
      continue;
    }

    // Standalone PN communication requires an unambiguous single active candidate
    if (ev.eventType === "PN_COMMUNICATED") {
      const compatible = groups
        .map((g, idx) => ({ g, idx, res: scoreCandidate(g, ev) }))
        .filter((item) => !item.res.blocked);

      const recentCompatible = compatible.filter((item) => {
        const lastEnd = item.g.events[item.g.events.length - 1].timestamp.end;
        return ev.timestamp.start >= lastEnd - 1;
      });

      const activePool = recentCompatible.length > 0 ? recentCompatible : compatible;

      if (activePool.length === 1) {
        const chosen = activePool[0];
        // Attach only if there is an explicit match OR a single unambiguous conversation context
        const hasEntityOrSequence =
          chosen.res.signals.length > 0 ||
          chosen.g.events.some((e) =>
            ["GATE_CLOSED_CONFIRMATION", "GATE_CLOSURE_INSTRUCTION", "GATE_OPENING_PERMISSION"].includes(
              e.eventType
            )
          );
        if (hasEntityOrSequence) {
          chosen.g.events.push(ev);
          chosen.g.evidence.add(
            "PN associated with sole compatible active transaction in recording"
          );
          for (const sig of chosen.res.signals) chosen.g.evidence.add(sig);
          chosen.g.ambiguities.add(
            "PN association based on conversational proximity; verify during review."
          );
          chosen.g.isUnverifiedPn = true;
          chosen.g.maxScore =
            chosen.g.maxScore === null
              ? Math.max(0.45, chosen.res.score)
              : Math.max(chosen.g.maxScore, chosen.res.score);
          continue;
        }
      }

      unassigned.push({
        event: ev,
        reason:
          activePool.length > 1
            ? `Ambiguous PN communication: ${activePool.length} candidate transactions exist.`
            : "PN communicated without an identifiable transaction context.",
      });
      continue;
    }

    // Score existing groups
    const scored = groups
      .map((g, idx) => ({ g, idx, res: scoreCandidate(g, ev) }))
      .filter((item) => !item.res.blocked && item.res.score >= 0.45)
      .sort((a, b) => b.res.score - a.res.score);

    // Avoid starting a second movement inside a transaction that already has a starter of the same type
    const filtered = scored.filter((item) => {
      if (
        ev.entities.trainNumber &&
        !item.g.primaryTrainNumber &&
        MOVEMENT_STARTERS.has(ev.eventType)
      ) {
        return false;
      }
      return true;
    });

    if (filtered.length >= 2 && filtered[0].res.score - filtered[1].res.score < 0.15) {
      unassigned.push({
        event: ev,
        reason: `Ambiguous association between ${filtered.length} transactions with similar correlation scores.`,
      });
      continue;
    }

    if (filtered.length >= 1) {
      const target = filtered[0];
      target.g.events.push(ev);
      if (!target.g.primaryTrainNumber && ev.entities.trainNumber) {
        target.g.primaryTrainNumber = ev.entities.trainNumber;
      }
      if (!target.g.gateNumber && ev.entities.gateNumber) {
        target.g.gateNumber = ev.entities.gateNumber;
      }
      if (!target.g.direction && ev.entities.direction) {
        target.g.direction = ev.entities.direction;
      }
      if (!target.g.stationName && ev.entities.stationName) {
        target.g.stationName = ev.entities.stationName;
      }
      if (!target.g.stationCode && ev.entities.stationCode) {
        target.g.stationCode = ev.entities.stationCode;
      }
      for (const sig of target.res.signals) {
        target.g.evidence.add(sig);
      }
      if (ev.extractionStatus === "UNCERTAIN") {
        target.g.ambiguities.add("Contains an event with UNCERTAIN extraction status.");
      }
      target.g.maxScore =
        target.g.maxScore === null
          ? target.res.score
          : Math.max(target.g.maxScore, target.res.score);
      continue;
    }

    // No strong match — start a new transaction only if the event carries meaningful operational identity
    const hasIdentity = Boolean(
      ev.entities.trainNumber ||
        ev.entities.gateNumber ||
        MOVEMENT_STARTERS.has(ev.eventType) ||
        ev.eventType === "GATE_CLOSED_CONFIRMATION" ||
        ev.eventType === "GATE_OPENED_CONFIRMATION" ||
        ev.eventType === "TRAIN_PASSAGE_STATEMENT"
    );

    if (hasIdentity) {
      const evidence = new Set<string>();
      evidence.add(`Initialized from ${ev.eventType}`);
      const ambiguities = new Set<string>();
      if (!ev.entities.trainNumber) {
        ambiguities.add("Train number is missing.");
      }
      if (!ev.entities.gateNumber) {
        ambiguities.add("LC gate number is missing.");
      }
      if (ev.extractionStatus === "UNCERTAIN") {
        ambiguities.add("Initialized from an UNCERTAIN extraction event.");
      }
      groups.push({
        primaryTrainNumber: ev.entities.trainNumber ?? null,
        gateNumber: ev.entities.gateNumber ?? null,
        direction: ev.entities.direction ?? null,
        stationName: ev.entities.stationName ?? null,
        stationCode: ev.entities.stationCode ?? null,
        events: [ev],
        evidence,
        ambiguities,
        maxScore: null,
        isUnverifiedPn: false,
      });
    } else {
      unassigned.push({
        event: ev,
        reason: "Insufficient train, gate, or directional context to form or join a transaction.",
      });
    }
  }

  const transactions: ReconstructedTransactionDraft[] = groups.map((g, index) => {
    const startTime = Math.min(...g.events.map((e) => e.timestamp.start));
    const endTime = Math.max(...g.events.map((e) => e.timestamp.end));

    // Recompute missing-field notes against final merged group
    const ambiguities = new Set<string>(
      [...g.ambiguities].filter((a) => {
        if (a === "Train number is missing." && g.primaryTrainNumber) return false;
        if (a === "LC gate number is missing." && g.gateNumber) return false;
        return true;
      })
    );

    const hasUncertainEvent = g.events.some((e) => e.extractionStatus === "UNCERTAIN");

    let status: TransactionStatus = "RECONSTRUCTED";
    if (hasUncertainEvent || g.isUnverifiedPn) {
      status = "NEEDS_REVIEW";
    } else if (g.events.length === 1 || !g.primaryTrainNumber || !g.gateNumber) {
      status = "INCOMPLETE";
    }

    const confidence = g.events.length === 1 ? null : g.maxScore;

    return {
      transactionId: `TX-${String(attemptNumber).padStart(2, "0")}-${String(index + 1).padStart(3, "0")}`,
      transactionStatus: status,
      primaryTrainNumber: g.primaryTrainNumber,
      gateNumber: g.gateNumber,
      direction: g.direction,
      stationName: g.stationName,
      stationCode: g.stationCode,
      events: g.events,
      startTime,
      endTime,
      correlationConfidence: confidence,
      correlationStrength: strengthFromScore(confidence),
      correlationEvidence: [...g.evidence],
      ambiguityReasons: [...ambiguities],
    };
  });

  return { transactions, unassigned };
}
