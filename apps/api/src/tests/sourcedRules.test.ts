/**
 * Tests for the compliance engine using the SOURCE-CITED rule definitions
 * (S.R.16.03, Southern Railway G&SR). Transcripts below are SYNTHETIC test
 * fixtures — not authenticated railway communication.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { SOURCED_RULE_SEEDS } from "../config/sourcedRules";
import {
  evaluateTransactionCompliance,
  type EvaluableEvent,
  type EvaluableRule,
} from "../services/complianceEngine";

const NO_RULE = SOURCED_RULE_SEEDS.find((r) => r.ruleId === "SR-16.03-NI-TEL-PN-NO")!;

function asRule(status: "PROVISIONAL" | "VERIFIED"): EvaluableRule {
  return {
    ...NO_RULE,
    version: 1,
    applicableDivisions: [],
    applicableStations: [],
    timingRequirements: [],
    verificationStatus: status,
    enabled: true,
  };
}

function ev(
  start: number,
  eventType: string,
  speakerRole: "SM" | "GK" | "UNKNOWN",
  entities: EvaluableEvent["entities"] = {}
): EvaluableEvent {
  return {
    _id: new Types.ObjectId(),
    eventType,
    speakerRole,
    entities,
    timestamp: { start, end: start + 3 },
    evidenceText: `[SYNTHETIC] ${eventType}`,
  };
}

// SYNTHETIC compliant sequence per S.R.16.03(iii)(a)(ii)(1)
const compliant = (): EvaluableEvent[] => [
  ev(0, "GATE_CLOSURE_INSTRUCTION", "SM", { trainNumber: "12345", direction: "UP", gateNumber: "12" }),
  ev(4, "PN_COMMUNICATED", "SM", { masterPN: "41" }),
  ev(9, "GATE_CLOSED_CONFIRMATION", "GK", { gateNumber: "12" }),
  ev(12, "PN_COMMUNICATED", "GK", { gatePN: "77" }),
];

const base = {
  scenarioId: "NORMAL_CLOSURE_NORMALLY_OPEN" as const,
  classificationStatus: "CLASSIFIED",
  transactionStatus: "RECONSTRUCTED",
  gateNormalState: "NORMALLY_OPEN" as const,
};

test("sourced rule as PROVISIONAL never yields a definitive verdict", () => {
  const out = evaluateTransactionCompliance({ ...base, events: compliant(), rules: [asRule("PROVISIONAL")] });
  assert.equal(out.overallStatus, "REVIEW_REQUIRED");
  assert.equal(out.passedChecks, 0);
  assert.equal(out.failedChecks, 0);
});

test("verified (synthetic test-only) rule: full SR 16.03 exchange is COMPLIANT", () => {
  const out = evaluateTransactionCompliance({ ...base, events: compliant(), rules: [asRule("VERIFIED")] });
  assert.equal(out.overallStatus, "COMPLIANT", out.evaluationSummary);
});

test("different SM and GK PN values are NOT a deviation (SR prescribes two separate PNs)", () => {
  const out = evaluateTransactionCompliance({ ...base, events: compliant(), rules: [asRule("VERIFIED")] });
  assert.ok(!out.individualRuleResults.some((r) => r.expectedCondition.includes("equals")));
});

test("PS timing rule (synthetic test-only VERIFIED): anchors Master PN -> Gate PN at 110–130s", () => {
  const timingSeed = SOURCED_RULE_SEEDS.find((r) => r.ruleId === "PS-TIMING-120S-PROV")!;
  const timingRule: EvaluableRule = {
    ...timingSeed,
    version: 1,
    applicableDivisions: [],
    applicableStations: [],
    timingRequirements: timingSeed.timingRequirements ?? [],
    verificationStatus: "VERIFIED",
    enabled: true,
  };
  const makeAt = (gap: number): EvaluableEvent[] => [
    ev(0, "GATE_CLOSURE_INSTRUCTION", "SM", { trainNumber: "12345", direction: "UP", gateNumber: "12" }),
    ev(10, "PN_COMMUNICATED", "SM", { masterPN: "41" }),
    ev(10 + gap, "PN_COMMUNICATED", "GK", { gatePN: "77" }),
  ];

  assert.equal(evaluateTransactionCompliance({ ...base, events: makeAt(110), rules: [timingRule] }).overallStatus, "COMPLIANT");
  assert.equal(evaluateTransactionCompliance({ ...base, events: makeAt(120), rules: [timingRule] }).overallStatus, "COMPLIANT");
  assert.equal(evaluateTransactionCompliance({ ...base, events: makeAt(130), rules: [timingRule] }).overallStatus, "COMPLIANT");
  assert.equal(evaluateTransactionCompliance({ ...base, events: makeAt(109), rules: [timingRule] }).overallStatus, "POTENTIAL_DEVIATION");
  assert.equal(evaluateTransactionCompliance({ ...base, events: makeAt(131), rules: [timingRule] }).overallStatus, "POTENTIAL_DEVIATION");
});

test("Gate PN before Master PN is a POTENTIAL_DEVIATION", () => {
  const events = compliant();
  events[1].timestamp = { start: 14, end: 16 }; // SM PN after GK PN
  const out = evaluateTransactionCompliance({ ...base, events, rules: [asRule("VERIFIED")] });
  assert.equal(out.overallStatus, "POTENTIAL_DEVIATION");
});

test("PN spoken by wrong role is a POTENTIAL_DEVIATION", () => {
  const events = compliant();
  events[3].speakerRole = "SM";
  const out = evaluateTransactionCompliance({ ...base, events, rules: [asRule("VERIFIED")] });
  assert.equal(out.overallStatus, "POTENTIAL_DEVIATION");
});

test("missing direction in SM advice requires review (could be an ASR miss)", () => {
  const events = compliant();
  events[0].entities = { trainNumber: "12345" };
  const out = evaluateTransactionCompliance({ ...base, events, rules: [asRule("VERIFIED")] });
  assert.equal(out.overallStatus, "REVIEW_REQUIRED");
});

test("missing Gate PN in an INCOMPLETE transaction is REVIEW_REQUIRED, not a deviation", () => {
  const events = compliant().slice(0, 3);
  const out = evaluateTransactionCompliance({
    ...base,
    transactionStatus: "INCOMPLETE",
    events,
    rules: [asRule("VERIFIED")],
  });
  assert.equal(out.overallStatus, "REVIEW_REQUIRED");
});

test("unknown speaker roles require review", () => {
  const events = compliant().map((e) => ({ ...e, speakerRole: "UNKNOWN" as const }));
  const out = evaluateTransactionCompliance({ ...base, events, rules: [asRule("VERIFIED")] });
  assert.equal(out.overallStatus, "REVIEW_REQUIRED");
});

test("normally-open rule does not apply when gate config is NORMALLY_CLOSED", () => {
  const out = evaluateTransactionCompliance({
    ...base,
    gateNormalState: "NORMALLY_CLOSED",
    events: compliant(),
    rules: [asRule("VERIFIED")],
  });
  assert.equal(out.overallStatus, "NOT_EVALUATED");
});

test("missing gate configuration means rule is not applicable", () => {
  const out = evaluateTransactionCompliance({
    ...base,
    gateNormalState: null,
    events: compliant(),
    rules: [asRule("VERIFIED")],
  });
  assert.equal(out.overallStatus, "NOT_EVALUATED");
});

test("every seeded rule carries full source metadata and SR rules invent no timing/equality", () => {
  for (const r of SOURCED_RULE_SEEDS) {
    assert.ok(r.sourceDocument && r.sourceSection && r.sourceUrl && r.sourceExcerpt);
    if (r.ruleId.startsWith("SR-")) {
      assert.equal(r.pnRequirements?.requireEquality, false);
      assert.equal(r.timingRequirements, undefined);
    }
  }
});
