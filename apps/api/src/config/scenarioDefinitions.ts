export const SCENARIO_IDS = [
  "NORMAL_CLOSURE_NORMALLY_OPEN",
  "PREVIOUS_TRAIN_NOT_PASSED",
  "TRAIN_MOVEMENT_CANCELLED",
  "CLOSURE_CONFIRMATION_NORMALLY_CLOSED",
  "RECLOSURE_AFTER_PERMITTED_OPENING",
  "PERMISSION_TO_OPEN_GATE",
] as const;

export type ScenarioId = (typeof SCENARIO_IDS)[number];

export interface ScenarioDefinition {
  scenarioId: ScenarioId;
  scenarioName: string;
  description: string;
  version: string;
  definitionStatus: "PROVISIONAL" | "VERIFIED";
  source: string;
  requiredEvidence: string[];
  supportingEvidence: string[];
  optionalEvidence: string[];
  contradictoryEvidence: string[];
  reviewConditions: string[];
}

export const SCENARIO_DEFINITION_VERSION = "1.0.0-provisional";
export const SCENARIO_DEFINITION_SOURCE =
  "Project conceptual specification (PROVISIONAL — pending verification against approved G&SR, SWR, and local operating instructions).";

export const SCENARIO_DEFINITIONS: ScenarioDefinition[] = [
  {
    scenarioId: "NORMAL_CLOSURE_NORMALLY_OPEN",
    scenarioName: "Normal closure at normally-open gate",
    description:
      "A normally-open LC gate is closed for an approaching train movement.",
    version: SCENARIO_DEFINITION_VERSION,
    definitionStatus: "PROVISIONAL",
    source: SCENARIO_DEFINITION_SOURCE,
    requiredEvidence: [
      "Verified gate normal operating state = NORMALLY_OPEN",
      "Gate closure instruction or confirmation event",
    ],
    supportingEvidence: [
      "Train number and LC gate number",
      "SM instruction followed by GK confirmation",
    ],
    optionalEvidence: ["UP/DN direction", "Master PN / Gate PN communication"],
    contradictoryEvidence: [
      "Verified gate normal state = NORMALLY_CLOSED",
      "Explicit re-closure following opening permission in the same movement",
    ],
    reviewConditions: [
      "Gate normal operating state is unverified or missing",
      "Closure confirmation is missing",
    ],
  },
  {
    scenarioId: "PREVIOUS_TRAIN_NOT_PASSED",
    scenarioName: "Previous train has not passed",
    description:
      "Communication explicitly states that a previous train has not yet passed the gate.",
    version: SCENARIO_DEFINITION_VERSION,
    definitionStatus: "PROVISIONAL",
    source: SCENARIO_DEFINITION_SOURCE,
    requiredEvidence: [
      "Explicit PREVIOUS_TRAIN_NOT_PASSED_STATEMENT event",
    ],
    supportingEvidence: [
      "Related train number or gate number context",
      "Reference to an earlier movement",
    ],
    optionalEvidence: ["UP/DN direction", "Speaker role"],
    contradictoryEvidence: [
      "Conflicting passage statement for the same train without sequence clarification",
    ],
    reviewConditions: [
      "Do not infer from absence of a train passage statement",
      "Referenced previous train is ambiguous",
    ],
  },
  {
    scenarioId: "TRAIN_MOVEMENT_CANCELLED",
    scenarioName: "Train movement cancelled",
    description:
      "Communication states that a train movement has been cancelled (communicated statement only; not official railway cancellation verification).",
    version: SCENARIO_DEFINITION_VERSION,
    definitionStatus: "PROVISIONAL",
    source: SCENARIO_DEFINITION_SOURCE,
    requiredEvidence: ["Explicit TRAIN_CANCELLATION_STATEMENT event"],
    supportingEvidence: ["Train number", "Contextual reference to an earlier movement"],
    optionalEvidence: ["Gate number", "UP/DN direction"],
    contradictoryEvidence: [
      "Simultaneous passage confirmation for the same train movement",
    ],
    reviewConditions: [
      "Official railway cancellation requires external operational records",
      "Train number is missing from the cancellation statement",
    ],
  },
  {
    scenarioId: "CLOSURE_CONFIRMATION_NORMALLY_CLOSED",
    scenarioName: "Closure confirmation at normally-closed gate",
    description:
      "Communication confirms the closed status of a gate whose verified normal state is normally closed.",
    version: SCENARIO_DEFINITION_VERSION,
    definitionStatus: "PROVISIONAL",
    source: SCENARIO_DEFINITION_SOURCE,
    requiredEvidence: [
      "Verified gate normal operating state = NORMALLY_CLOSED",
      "GATE_CLOSED_CONFIRMATION event",
    ],
    supportingEvidence: ["Gate number", "Train number", "Speaker role"],
    optionalEvidence: ["UP/DN direction", "PN communication"],
    contradictoryEvidence: [
      "Verified gate normal state = NORMALLY_OPEN",
    ],
    reviewConditions: [
      "Gate normal operating state is unverified or missing",
      "Do not infer normally-closed state from conversation wording",
    ],
  },
  {
    scenarioId: "RECLOSURE_AFTER_PERMITTED_OPENING",
    scenarioName: "Re-closure after permitted opening",
    description:
      "A gate previously permitted to open is instructed or confirmed to close again.",
    version: SCENARIO_DEFINITION_VERSION,
    definitionStatus: "PROVISIONAL",
    source: SCENARIO_DEFINITION_SOURCE,
    requiredEvidence: [
      "Explicit re-closure event (GATE_RE_CLOSURE_INSTRUCTION / GATE_RE_CLOSED_CONFIRMATION) OR prior opening permission followed by closure instruction",
    ],
    supportingEvidence: [
      "Earlier GATE_OPENING_PERMISSION or GATE_OPENED_CONFIRMATION on the same gate",
      "Matching gate number",
    ],
    optionalEvidence: ["Train number", "UP/DN direction", "PN communication"],
    contradictoryEvidence: ["No opening history and no explicit re-closure language"],
    reviewConditions: [
      "Earlier opening permission event is missing from partial recording",
      "Multiple trains share the same gate without clear sequence",
    ],
  },
  {
    scenarioId: "PERMISSION_TO_OPEN_GATE",
    scenarioName: "Permission to open gate",
    description:
      "Communication conveys permission to open the LC gate (distinct from physical gate-opened confirmation).",
    version: SCENARIO_DEFINITION_VERSION,
    definitionStatus: "PROVISIONAL",
    source: SCENARIO_DEFINITION_SOURCE,
    requiredEvidence: ["Explicit GATE_OPENING_PERMISSION event"],
    supportingEvidence: ["Gate number", "Train context", "Speaker role"],
    optionalEvidence: [
      "Subsequent GATE_OPENED_CONFIRMATION",
      "PN communication",
    ],
    contradictoryEvidence: [
      "Subsequent closure instruction without clarified sequence",
    ],
    reviewConditions: [
      "Only GATE_OPENED_CONFIRMATION present without opening permission",
      "Gate number is missing",
    ],
  },
];

export const SCENARIO_DEFINITION_MAP = new Map<ScenarioId, ScenarioDefinition>(
  SCENARIO_DEFINITIONS.map((def) => [def.scenarioId, def])
);
