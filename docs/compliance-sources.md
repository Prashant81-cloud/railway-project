# Compliance Source Registry

This registry lists every document used (or still needed) to configure the railway compliance rule engine. Nothing in the rule engine is derived from sources outside this list.

## 1. Documents obtained and used

### S-01 — G&SR Chapter XVI (Level Crossings), Southern Railway

| Field | Value |
| :--- | :--- |
| Document | General and Subsidiary Rules (G&SR), Southern Railway — Chapter XVI: Level Crossings (GR 16.01–16.11 with SR) |
| Version | Pages 383–392; incorporates Correction Memo No. 4 dt 02.04.07, 01/2014 dt 14.07.14, 03/2021 dt 25.08.2021 |
| Publisher / host | Southern Railway, Multi-Disciplinary Zonal Training Institute (MDZTI), railnet.in |
| URL | https://railnet.in/sr/mdzti/content/files/Chapter-16.pdf |
| Local copy | [SR_Chapter-16_SouthernRly_MDZTI.pdf](sources/SR_Chapter-16_SouthernRly_MDZTI.pdf) |
| Retrieved | 22 Dec 2026 |
| Status | Used for **PROVISIONAL** rules only (see §3) |

**Clauses used:**

- **GR 16.03(1)** (p. 384) — gates are kept constantly closed across the road *unless special instructions* permit a gate to be normally open. → Confirms that gate normal state (normally open / normally closed) must come from special instructions / gate configuration, never from the conversation. Already enforced in Phase 7.
- **SR 16.03(ii)(a)** (p. 385) — detailed working instructions for LC gates with bell/telephone communication must be embodied in the **Station Working Rules**. → SWR is the controlling document for station-level detail.
- **SR 16.03(iii)(a)(ii)(1)** (p. 386) — non-interlocked LC **inside** First Stop signal with telephone: SM advises particulars (train number, description, direction, probable arrival/departure) and communicates a Private Number; Gateman acknowledges by repeating the particulars, closes and secures the gate, then communicates a Private Number to the SM. Both PNs entered in a register.
- **SR 16.03(iii)(a)(iii)(2)** (p. 387) — same procedure for non-interlocked LC **outside** First Stop signal with telephone (before granting line clear / despatch / shunt).
- **SR 16.03(iii)(a)(ii)(2)** and **(iii)(b)** (pp. 386–388) — telephone failure / no response procedures (recorded as exceptions; not evaluable from SM–GK audio).
- **SR 16.03(iii)(a)(iv)** (p. 388) — normally-closed gates **without** telephone: Gateman opens only after personally ensuring no train is approaching (out of scope — no SM–GK call exists).

**Key finding that corrected an earlier assumption:** the SR prescribes **two separate Private Numbers** (one from the SM, one from the Gateman). It does **not** require the Master PN and Gate PN to be equal. No equality check is configured.

**No timing threshold** (e.g. the "120 s ± 10 s" figure discussed earlier) appears in this source. No timing rule is configured from S-01.

### S-02 — Official Problem Statement (Provided by User)

| Field | Value |
| :--- | :--- |
| Document | *AI-Enabled Compliance Monitoring of Standardised Communication at Non-Interlocked Level Crossing Gates* |
| Local copy | [problem-statement.md](sources/problem-statement.md) |
| Retrieved | 22 Dec 2026 (provided verbatim by user) |
| Status | **PROVISIONAL** — explicitly subject to formal approval by the Railway Safety Department |

**Key additions from S-02:**
- Confirms all **six primary scenarios** (Section C).
- Specifies an initial configurable timing interval of **120 s ± 10 s (110–130 s)** between SM instruction/Master PN and GK Gate PN (Section D) — seeded separately as `PS-TIMING-120S-PROV` (**PROVISIONAL** only).
- Adds **Train Departure / Passage Notification** from the station by SM (Objectives #9 & Section G) — implemented as event category `TRAIN_DEPARTURE_PASSAGE_NOTIFICATION` (additional assurance; not an automatic violation).
- Confirms **Multiple Train / Multiple Gate / Group Communication** separation (Section E).
- Defines **Daily Safety Intelligence & Reporting** (Section H) — scheduled for **Phase 9**.

## 2. Documents searched for but not obtainable

| Document | Result |
| :--- | :--- |
| Bhashini *Safety Innovation Challenge* problem statement (https://bhashini.gov.in/sahyogi/hackathon/safety-innovation-challenge) — likely the origin of the six scenario definitions | Page is a JavaScript app; could not be read from the command line, and the browser tool was unavailable (Chrome remote debugging not enabled). |
| "JPO on NI LC Gates" (Scribd document 986825362) | Blocked by an anti-bot challenge; not bypassed. |
| Railway Board voice-logger directive for NI LC gates | Only press coverage found; no primary circular text. |
| Station Working Rules / Gate Working Rules for the monitored station(s) | Station-specific and not publicly available. |

## 3. Rules seeded from these sources

Seeded with `npm run rules:seed` (`apps/api/src/config/sourcedRules.ts`). Both are **PROVISIONAL** and **enabled**, so they run but can only produce `REVIEW_REQUIRED`.

| Rule ID | Scenario | Gate config | Checks |
| :--- | :--- | :--- | :--- |
| `SR-16.03-NI-TEL-PN-NO` | `NORMAL_CLOSURE_NORMALLY_OPEN` | `NORMALLY_OPEN` | SM advice present (by SM, with train number + direction) → GK closure confirmation (by GK); SM PN present (by SM); GK PN present (by GK); SM PN before GK PN |
| `SR-16.03-NI-TEL-PN-NC` | `CLOSURE_CONFIRMATION_NORMALLY_CLOSED` | `NORMALLY_CLOSED` | Same as above |

**Why PROVISIONAL and not VERIFIED:**

1. This is the **Southern Railway** zonal SR. Your station may belong to a different zone whose SR 16.03 wording differs.
2. SR 16.03(ii)(a) and Note (1) to SR 16.03(iii)(a)(iii) say the station's **SWR / Gate Working Rules** must specify the procedure. These could add or change steps.
3. The mapping "SM advice of particulars → `GATE_CLOSURE_INSTRUCTION` event" is an implementation interpretation that an authorised official should confirm.

**Not evaluated from audio** (by design): train description, probable arrival/departure time, the Gateman repeating the particulars, physical gate state, and register entries.

## 4. Scenarios with no sourced rule (nothing seeded)

| Scenario | Document needed |
| :--- | :--- |
| `PREVIOUS_TRAIN_NOT_PASSED` | SWR Appendix / Gate Working Rules / divisional JPO |
| `TRAIN_MOVEMENT_CANCELLED` | SWR / JPO procedure for cancelling an advised movement or PN |
| `RECLOSURE_AFTER_PERMITTED_OPENING` | SWR / Gate Working Rules |
| `PERMISSION_TO_OPEN_GATE` | SWR / Gate Working Rules — GR 16.03 only says gates open "when it is necessary and safe" |

These return `NOT_EVALUATED` until a source-cited rule is added.

## 5. How to promote a rule to VERIFIED

Only an authorised railway safety official should do this, after confirming the clause applies to the zone, division and station being monitored:

```bash
cd apps/api
npm run rules:verify -- --rule SR-16.03-NI-TEL-PN-NO \
  --verified-by "Name, Designation" \
  --evidence "Confirmed against <zone> G&SR SR 16.03(iii)(a)(ii)(1) and SWR <station> Appendix-A <rev>, para <n>" \
  --zones <ZONE> --stations <STATION_CODE> --confirm
```

This creates a new rule version (history is kept), records the verifier and evidence, and disables the provisional version.

## 6. What you need to provide

1. The **official problem statement** with the six scenario definitions (Bhashini Safety Innovation Challenge attachment or equivalent).
2. The **zonal G&SR Chapter XVI** for the zone(s) being monitored, if not Southern Railway.
3. **SWR Appendix / Gate Working Rules** for each monitored station and LC gate.
4. Any **divisional JPO** on non-interlocked LC gate working and voice-logger checks.
5. **Gate configuration data**: LC number, normal position (open/closed to road), inside/outside First Stop signal, interlocked or not, and communication type.
6. Any officially prescribed **timing requirement**, with its clause reference.
