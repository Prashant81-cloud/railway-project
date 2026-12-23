# Official Problem Statement (Provided by User)

**Title:** AI-Enabled Compliance Monitoring of Standardised Communication at Non-Interlocked Level Crossing Gates

**Status:** Saved verbatim as Source **S-02** in [compliance-sources.md](compliance-sources.md). All timing thresholds, scenario rules, and deviation classifications described here are **PROVISIONAL** and explicitly subject to formal confirmation/approval by the Railway Safety Department.

## Objectives

1. Transcribe voice logger recordings and identify speakers as Station Master or Gate Keeper, wherever technically feasible.
2. Extract operational information, including LC Gate number, train number, UP/DN direction, action or instruction, Master PN, Gate PN and timestamps.
3. Identify the applicable operating scenario for normally-open and normally-closed gates.
4. Reconstruct each communication transaction at the Gate–Train–Direction level.
5. Validate Master PN and Gate PN correlation, prescribed sequence and applicable timing window.
6. Identify multiple train movements, multiple directions and multiple LC Gate communications without incorrectly combining separate transactions.
7. Generate daily compliance summaries, gate-wise reports and exception-level evidence.
8. Provide confidence-based routing and human verification for unclear audio, overlapping speech, ambiguous identifiers or insufficient evidence.
9. Identify and capture Station Master communications notifying the Gate Keeper about train departure or passage from the station, and correlate these with the relevant operational transaction.

## Key Provisional Parameters & Requirements

- **Six Primary Scenarios (Section C):**
  1. Normal closure at a normally-open gate (`NORMAL_CLOSURE_NORMALLY_OPEN`)
  2. Previous train not passed (`PREVIOUS_TRAIN_NOT_PASSED`)
  3. Train movement cancelled (`TRAIN_MOVEMENT_CANCELLED`)
  4. Closure confirmation at a normally-closed gate (`CLOSURE_CONFIRMATION_NORMALLY_CLOSED`)
  5. Re-closure after permitted opening (`RECLOSURE_AFTER_PERMITTED_OPENING`)
  6. Permission to open the gate (`PERMISSION_TO_OPEN_GATE`)
- **Initial Configurable Timing Interval (Section D):** 120 seconds ±10 seconds (**110–130 seconds**) between SM instruction/Master PN and GK Gate PN — *subject to formal Railway approval and configurable requirements*.
- **Multiple Train & Multiple Gate Communication (Section E):** Maintain separate Gate–Train–Direction transactions; handle group/simultaneous multi-gate communications without cross-associating gate-wise PNs.
- **Train Departure / Passage Notification (Section G):** Capture SM notifications that a train departed from or passed the station as a separate operational event (`TRAIN_DEPARTURE_PASSAGE_NOTIFICATION`), treated as configurable additional assurance (not an automatic violation unless prescribed by G&SR/SWR).
- **Daily Safety Intelligence & Reporting (Section H):** Daily summaries, gate-wise compliance views, and exception-level evidence drill-down to transcript & audio (scheduled for **Phase 9**).
- **Future Assurance Mechanisms (Out of Current Scope):** APNG (Automatic Private Number Generation) and CCTV visual corroboration, subject to feasibility and Railway approvals.
