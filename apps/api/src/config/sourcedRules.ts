/**
 * Source-cited railway rule definitions.
 *
 * Every rule here is transcribed from a document actually downloaded into
 * docs/sources/ and cited clause-by-clause. They are seeded as PROVISIONAL
 * because:
 *   1. The copy is the Southern Railway G&SR (Chapter XVI) hosted by the
 *      Southern Railway MDZTI training portal (railnet.in), not a certified
 *      copy for the zone/division/station being monitored.
 *   2. SR 16.03(ii)(a) states that detailed working instructions for gates with
 *      telephone communication must be embodied in the Station Working Rules
 *      (SWR) / Gate Working Rules, which are station-specific and not public.
 *
 * An authorised verifier must confirm applicability (zone, division, station,
 * gate) before promoting any rule to VERIFIED via `npm run rules:verify`.
 */

import type { ScenarioId } from "./scenarioDefinitions";

export interface SourcedRuleSeed {
  ruleId: string;
  ruleName: string;
  description: string;
  scenarioId: ScenarioId;
  sourceDocument: string;
  sourceVersion: string;
  sourceSection: string;
  sourcePage: string;
  sourceUrl: string;
  sourceAuthority: string;
  sourceExcerpt: string;
  verificationNotes: string;
  applicableZones: string[];
  applicableGateConfigurations: Array<"NORMALLY_OPEN" | "NORMALLY_CLOSED">;
  requiredEvents: Array<{ eventType: string; description: string }>;
  requiredSequence: Array<{ fromEventType: string; toEventType: string; description: string }>;
  roleRequirements: Array<{ eventType: string; expectedRole: "SM" | "GK" }>;
  entityRequirements: Array<{
    eventType: string;
    entity: "trainNumber" | "gateNumber" | "direction";
    description: string;
  }>;
  pnRequirements: {
    requireMasterPN: boolean;
    requireGatePN: boolean;
    requireEquality: boolean;
    masterPnExpectedRole: "SM" | "GK" | null;
    gatePnExpectedRole: "SM" | "GK" | null;
    requireMasterBeforeGate: boolean;
    description: string;
  } | null;
  exceptions: string[];
  timingRequirements?: Array<{
    fromEventType: string;
    toEventType: string;
    fromEventFilter?: "ANY" | "MASTER_PN" | "GATE_PN" | null;
    toEventFilter?: "ANY" | "MASTER_PN" | "GATE_PN" | null;
    minSeconds: number | null;
    maxSeconds: number | null;
    unit: string;
    description: string;
  }>;
}

const SR_DOC = "General and Subsidiary Rules (G&SR), Southern Railway — Chapter XVI: Level Crossings";
const SR_VERSION =
  "Southern Railway G&SR (pages 383–392), incorporating Correction Memo No. 4 dt 02.04.07, 01/2014 dt 14.07.14, 03/2021 dt 25.08.2021";
const SR_URL = "https://railnet.in/sr/mdzti/content/files/Chapter-16.pdf";
const SR_LOCAL = "docs/sources/SR_Chapter-16_SouthernRly_MDZTI.pdf";

const SR_EXCERPT_INSIDE =
  "S.R.16.03(iii)(a)(ii)(1) If telephone communication is provided between the level crossing and the Station/Cabin and the level crossing gate is not interlocked with signals of the station, the Station Master/Cabin Station Master before authorizing a train/shunt movement across the level crossing shall advise the Gateman about the particulars of the train with its number, description, direction of movement and probable arrival/departure and communicate a private number to the Gateman on duty. The Gateman on duty must acknowledge by repeating the particulars of the train, close and secure the gates of the level crossing against road traffic and then communicate a Private Number to the Station Master. The communication of a Private Number by the Station Master/Cabin Station Master is an assurance that he had informed the Gateman at the level crossing about the details of the shunt movement/movement of the train, and by the Gateman is an assurance that the gates are closed and secured against road traffic. The Private Numbers exchanged between the Gateman and the Station Master/Cabin Station Master must be entered in a register specially maintained for this purpose.";

const SR_EXCERPT_OUTSIDE =
  "S.R.16.03(iii)(a)(iii)(2) In the case of non-interlocked level crossing situated outside the First Stop signal provided with phone communication with the Station/Cabin, before granting line clear for a Down or Up train or before despatch of an Up or Down train or before authorizing any shunt movement across the level crossing, the Station Master/Cabin Station Master shall advise the Gateman about the particulars of the train with its number, description, direction of movement and probable departure from the adjacent block station or from his station and communicate a Private Number to the Gateman on duty. The Gateman on duty must acknowledge by repeating the particulars of the train close and secure the gates of the level crossing against road traffic and then communicate a Private Number to Station Master/Cabin Station Master on duty.";

const COMMON_NOTES =
  "PROVISIONAL. Transcribed verbatim from the Southern Railway zonal G&SR copy (local file: " +
  SR_LOCAL +
  "). Requires confirmation that (a) the monitored station follows Southern Railway SR or an equivalent clause in its own zonal SR, and (b) the station's SWR / Gate Working Rules do not add or alter steps (per SR 16.03(ii)(a) and Note (1) to SR 16.03(iii)(a)(iii)). " +
  "Implementation mapping (interpretation, needs verifier sign-off): SM 'advice of particulars' is matched to the extracted GATE_CLOSURE_INSTRUCTION event; 'Master PN' = PN communicated by SM; 'Gate PN' = PN communicated by Gateman. " +
  "The SR prescribes TWO separate Private Numbers — it does NOT require the two numbers to be equal, so no equality check is configured. " +
  "Not evaluated from audio: train 'description' and 'probable arrival/departure' (not extracted in Phase 5), GK 'repeating the particulars' acknowledgement, physical closure, and register entries. No timing threshold is prescribed by this source.";

function closureRule(
  ruleId: string,
  scenarioId: ScenarioId,
  gateConfig: "NORMALLY_OPEN" | "NORMALLY_CLOSED",
  scenarioLabel: string
): SourcedRuleSeed {
  return {
    ruleId,
    ruleName: `PN exchange before train movement across non-interlocked LC with telephone (${scenarioLabel})`,
    description:
      "Before authorising a train/shunt movement across a non-interlocked LC gate provided with telephone communication, the SM advises the Gateman of train particulars (number, description, direction, probable arrival/departure) and communicates a Private Number; the Gateman acknowledges by repeating the particulars, closes and secures the gate, then communicates his own Private Number to the SM.",
    scenarioId,
    sourceDocument: SR_DOC,
    sourceVersion: SR_VERSION,
    sourceSection: "S.R.16.03(iii)(a)(ii)(1) [LC inside First Stop signal]; S.R.16.03(iii)(a)(iii)(2) [LC outside First Stop signal]",
    sourcePage: "386–387",
    sourceUrl: SR_URL,
    sourceAuthority: "Southern Railway (Zonal Subsidiary Rules under GR 16.03)",
    sourceExcerpt: `${SR_EXCERPT_INSIDE}\n\n${SR_EXCERPT_OUTSIDE}`,
    verificationNotes: COMMON_NOTES,
    applicableZones: [],
    applicableGateConfigurations: [gateConfig],
    requiredEvents: [
      {
        eventType: "GATE_CLOSURE_INSTRUCTION",
        description: "SM advises Gateman of train particulars before authorising movement (mapped).",
      },
      {
        eventType: "GATE_CLOSED_CONFIRMATION",
        description: "Gateman confirms gate closed and secured against road traffic.",
      },
    ],
    requiredSequence: [
      {
        fromEventType: "GATE_CLOSURE_INSTRUCTION",
        toEventType: "GATE_CLOSED_CONFIRMATION",
        description: "SM advice precedes Gateman's closure assurance.",
      },
    ],
    roleRequirements: [
      { eventType: "GATE_CLOSURE_INSTRUCTION", expectedRole: "SM" },
      { eventType: "GATE_CLOSED_CONFIRMATION", expectedRole: "GK" },
    ],
    entityRequirements: [
      {
        eventType: "GATE_CLOSURE_INSTRUCTION",
        entity: "trainNumber",
        description: "SR: 'particulars of the train with its number'.",
      },
      {
        eventType: "GATE_CLOSURE_INSTRUCTION",
        entity: "direction",
        description: "SR: 'direction of movement'.",
      },
    ],
    pnRequirements: {
      requireMasterPN: true,
      requireGatePN: true,
      requireEquality: false,
      masterPnExpectedRole: "SM",
      gatePnExpectedRole: "GK",
      requireMasterBeforeGate: true,
      description:
        "SM communicates a PN to the Gateman; Gateman then communicates a PN to the SM after closing and securing the gate. Equality is not prescribed.",
    },
    exceptions: [
      "S.R.16.03(iii)(a)(ii)(2) / (iii)(b): telephone failure or no response from Gateman — alternative procedure (competent railway servant deputed / Caution Order). Not evaluable from SM–GK audio.",
      "Interlocked LC gates follow S.R.16.03(iii)(a)(i)(1) / (iii)(1) instead — no PN exchange prescribed there.",
    ],
  };
}

export const SOURCED_RULE_SEEDS: SourcedRuleSeed[] = [
  closureRule(
    "SR-16.03-NI-TEL-PN-NO",
    "NORMAL_CLOSURE_NORMALLY_OPEN",
    "NORMALLY_OPEN",
    "normally-open gate"
  ),
  closureRule(
    "SR-16.03-NI-TEL-PN-NC",
    "CLOSURE_CONFIRMATION_NORMALLY_CLOSED",
    "NORMALLY_CLOSED",
    "normally-closed gate"
  ),
  {
    ruleId: "PS-TIMING-120S-PROV",
    ruleName: "Initial provisional timing window (120 s ± 10 s: 110–130 s)",
    description:
      "Initial expected elapsed interval between the Station Master instruction / Master PN and the Gate Keeper's Gate PN/confirmation, subject to formal Railway Safety Department approval.",
    scenarioId: "NORMAL_CLOSURE_NORMALLY_OPEN",
    sourceDocument: "Official Problem Statement — Section D (Master PN, Gate PN and Timing Validation)",
    sourceVersion: "Problem Statement (provided 22 Dec 2026)",
    sourceSection: "Section D — Master PN, Gate PN and Timing Validation",
    sourcePage: "N/A",
    sourceUrl: "docs/sources/problem-statement.md",
    sourceAuthority: "Project Problem Statement (NOT an approved G&SR/SWR rule)",
    sourceExcerpt:
      "Use an initial expected interval of 120 seconds with a tolerance of ±10 seconds (110–130 seconds), subject to formal Railway approval and configurable requirements.",
    verificationNotes:
      "PROVISIONAL ONLY. This threshold comes from the project Problem Statement, NOT from G&SR Chapter XVI. It must remain PROVISIONAL (never producing definitive violations) until formally approved by the Railway Safety Department.",
    applicableZones: [],
    applicableGateConfigurations: ["NORMALLY_OPEN"],
    requiredEvents: [],
    requiredSequence: [],
    roleRequirements: [],
    entityRequirements: [],
    pnRequirements: null,
    timingRequirements: [
      {
        fromEventType: "PN_COMMUNICATED",
        fromEventFilter: "MASTER_PN",
        toEventType: "PN_COMMUNICATED",
        toEventFilter: "GATE_PN",
        minSeconds: 110,
        maxSeconds: 130,
        unit: "seconds",
        description:
          "Initial configurable interval (120 s ± 10 s) from SM Master PN to GK Gate PN, pending Railway Safety approval.",
      },
    ],
    exceptions: [
      "Subject to formal Railway Safety Department confirmation; do not treat as a universal rule.",
    ],
  },
  {
    ruleId: "DEMO-S2-PREV-TRAIN",
    ruleName: "[DEMO] Previous train not passed acknowledgement",
    description:
      "Hackathon provisional rule derived from Problem Statement Section C (Scenario 2). Ensures explicit communication of unresolved previous train status and gate reference.",
    scenarioId: "PREVIOUS_TRAIN_NOT_PASSED",
    sourceDocument: "Official Problem Statement — Section C (HACKATHON DEMO — PROVISIONAL)",
    sourceVersion: "Problem Statement (22 Dec 2026)",
    sourceSection: "Scenario 2 — Previous train not passed",
    sourcePage: "N/A",
    sourceUrl: "docs/sources/problem-statement.md",
    sourceAuthority: "Hackathon Demo Placeholder (NOT an approved G&SR/SWR rule)",
    sourceExcerpt:
      "Previous train not passed — apply scenario-specific rules rather than one common validation sequence.",
    verificationNotes:
      "PROVISIONAL HACKATHON RULE. Replace with station-specific SWR/JPO clause before production use.",
    applicableZones: [],
    applicableGateConfigurations: [],
    requiredEvents: [
      {
        eventType: "PREVIOUS_TRAIN_NOT_PASSED_STATEMENT",
        description: "Explicit statement that the previous train has not yet passed the gate.",
      },
    ],
    requiredSequence: [],
    roleRequirements: [],
    entityRequirements: [],
    pnRequirements: null,
    exceptions: ["Requires SWR / divisional JPO verification before promoting to VERIFIED."],
  },
  {
    ruleId: "DEMO-S3-CANCEL",
    ruleName: "[DEMO] Train movement cancellation communication",
    description:
      "Hackathon provisional rule derived from Problem Statement Section C (Scenario 3). Checks that cancellation statement includes train context (communicated only; not official cancellation verification).",
    scenarioId: "TRAIN_MOVEMENT_CANCELLED",
    sourceDocument: "Official Problem Statement — Section C (HACKATHON DEMO — PROVISIONAL)",
    sourceVersion: "Problem Statement (22 Dec 2026)",
    sourceSection: "Scenario 3 — Train movement cancelled",
    sourcePage: "N/A",
    sourceUrl: "docs/sources/problem-statement.md",
    sourceAuthority: "Hackathon Demo Placeholder (NOT an approved G&SR/SWR rule)",
    sourceExcerpt:
      "Train movement cancelled — communicated cancellation statement; official status requires external operational records.",
    verificationNotes:
      "PROVISIONAL HACKATHON RULE. Voice logger establishes only that cancellation was communicated.",
    applicableZones: [],
    applicableGateConfigurations: [],
    requiredEvents: [
      {
        eventType: "TRAIN_CANCELLATION_STATEMENT",
        description: "Explicit statement communicating cancellation of a train movement.",
      },
    ],
    requiredSequence: [],
    roleRequirements: [{ eventType: "TRAIN_CANCELLATION_STATEMENT", expectedRole: "SM" }],
    entityRequirements: [
      {
        eventType: "TRAIN_CANCELLATION_STATEMENT",
        entity: "trainNumber",
        description: "Train number associated with the cancelled movement.",
      },
    ],
    pnRequirements: null,
    exceptions: ["Requires SWR / JPO verification before promoting to VERIFIED."],
  },
  {
    ruleId: "DEMO-S5-RECLOSURE",
    ruleName: "[DEMO] Re-closure after permitted opening",
    description:
      "Hackathon provisional rule derived from Problem Statement Section C (Scenario 5). Checks re-closure communication and sequence following an earlier opening permission.",
    scenarioId: "RECLOSURE_AFTER_PERMITTED_OPENING",
    sourceDocument: "Official Problem Statement — Section C (HACKATHON DEMO — PROVISIONAL)",
    sourceVersion: "Problem Statement (22 Dec 2026)",
    sourceSection: "Scenario 5 — Re-closure after permitted opening",
    sourcePage: "N/A",
    sourceUrl: "docs/sources/problem-statement.md",
    sourceAuthority: "Hackathon Demo Placeholder (NOT an approved G&SR/SWR rule)",
    sourceExcerpt:
      "Re-closure after permitted opening — validate using transaction history and scenario-specific sequence.",
    verificationNotes:
      "PROVISIONAL HACKATHON RULE. Replace with station-specific SWR / Gate Working Rules clause.",
    applicableZones: [],
    applicableGateConfigurations: [],
    requiredEvents: [
      {
        eventType: "GATE_RE_CLOSURE_INSTRUCTION",
        description: "Instruction to re-close the gate after a permitted opening.",
      },
    ],
    requiredSequence: [],
    roleRequirements: [],
    entityRequirements: [],
    pnRequirements: null,
    exceptions: ["Requires SWR / Gate Working Rules verification before promoting to VERIFIED."],
  },
  {
    ruleId: "DEMO-S6-OPEN-PERM",
    ruleName: "[DEMO] Permission to open the LC gate",
    description:
      "Hackathon provisional rule derived from Problem Statement Section C (Scenario 6). Verifies opening permission is explicitly communicated by SM.",
    scenarioId: "PERMISSION_TO_OPEN_GATE",
    sourceDocument: "Official Problem Statement — Section C (HACKATHON DEMO — PROVISIONAL)",
    sourceVersion: "Problem Statement (22 Dec 2026)",
    sourceSection: "Scenario 6 — Permission to open the gate",
    sourcePage: "N/A",
    sourceUrl: "docs/sources/problem-statement.md",
    sourceAuthority: "Hackathon Demo Placeholder (NOT an approved G&SR/SWR rule)",
    sourceExcerpt:
      "Permission to open the gate — distinguish permission communicated from physical gate opening.",
    verificationNotes:
      "PROVISIONAL HACKATHON RULE. Replace with station-specific SWR / Gate Working Rules clause.",
    applicableZones: [],
    applicableGateConfigurations: [],
    requiredEvents: [
      {
        eventType: "GATE_OPENING_PERMISSION",
        description: "Explicit permission from SM to open the LC gate.",
      },
    ],
    requiredSequence: [],
    roleRequirements: [{ eventType: "GATE_OPENING_PERMISSION", expectedRole: "SM" }],
    entityRequirements: [],
    pnRequirements: null,
    exceptions: ["Requires SWR / Gate Working Rules verification before promoting to VERIFIED."],
  },
];

/**
 * Scenarios for which NO communication procedure was found in the obtained
 * sources. Rules for these must come from the station's SWR / Gate Working
 * Rules / divisional JPO. Nothing is seeded for them.
 */
export const UNSOURCED_SCENARIOS: Array<{ scenarioId: ScenarioId; missingSource: string }> = [
  {
    scenarioId: "PREVIOUS_TRAIN_NOT_PASSED",
    missingSource: "Procedure when a previous train has not cleared the LC — expected in SWR Appendix / Gate Working Rules / divisional JPO.",
  },
  {
    scenarioId: "TRAIN_MOVEMENT_CANCELLED",
    missingSource: "Procedure for cancelling an advised movement / PN after cancellation — expected in SWR / JPO.",
  },
  {
    scenarioId: "RECLOSURE_AFTER_PERMITTED_OPENING",
    missingSource: "Re-closure procedure after opening was permitted — expected in SWR / Gate Working Rules.",
  },
  {
    scenarioId: "PERMISSION_TO_OPEN_GATE",
    missingSource: "Whether SM permission and/or PN is required before the Gateman opens the gate — GR/SR 16.03 only state gates open 'when it is necessary and safe'; exact procedure expected in SWR / Gate Working Rules.",
  },
];
