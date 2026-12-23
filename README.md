# Railway Compliance Monitor

AI-Based Compliance Monitoring System for Standardised Communication at Non-Interlocked Railway Level Crossing Gates.

> **Decision-Support Only:** This system assists authorised railway staff in monitoring SM–GK voice logger communications. It does not replace railway authorities, operational personnel, or official railway procedures.

## Project Status

**Phase 3 — Speech-to-Text Transcription (ASR)**

- Phase 1: Three-app monorepo foundation (`web`, `api`, `ai-service`) + health checks
- Phase 2: Recording upload, magic-byte validation, local storage abstraction, byte-range streaming, FFmpeg audio preparation (16 kHz mono 16-bit PCM WAV)
- Phase 3: Multilingual local ASR transcription via `faster-whisper` (preserves original spoken language — Hindi/English/mixed — with timestamped segments and audio-seek playback)
- No speaker diarization, entity extraction, transaction reconstruction, or compliance rules yet (deferred to Phase 4+)

## ASR Configuration (`apps/ai-service`)

`faster-whisper` runs locally on CPU with no paid API required. The model is lazy-loaded once on the first transcription request and cached in memory.

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ASR_MODEL` | `small` | Whisper model size (`tiny`, `base`, `small`, `medium`, etc.) |
| `ASR_DEVICE` | `cpu` | Execution device |
| `ASR_COMPUTE_TYPE` | `int8` | Quantization for CPU efficiency |
| `ASR_VAD_FILTER` | `true` | Voice activity filtering to reduce silence hallucinations |
| `ASR_TASK` | `transcribe` | Preserves original spoken language (never auto-translates) |

Note: On Apple Silicon Macs, ensure native `arm64` FFmpeg/FFprobe is installed (`brew install ffmpeg`).

### How to Transcribe a Recording

1. Open a recording in `/recordings/:id`.
2. Click **Prepare Audio** (generates a separate 16 kHz mono 16-bit PCM WAV working copy).
3. Click **Transcribe Audio** (calls `POST /api/recordings/:id/transcribe` → Python `POST /transcribe`).
4. Click any timestamped segment to seek and play that exact moment in the original audio.

### Known ASR Limitations

- First transcription downloads the Whisper model weights from Hugging Face (internet required once).
- Background noise, crosstalk, and accents in real railway voice logger recordings may reduce accuracy; raw ASR output is always preserved without automatic word replacement.
- Speaker identity (SM vs GK), train/gate numbers, and Private Numbers are **not** extracted in Phase 3.

## Phase 4 — Speaker Diarization & Role Identification

### Configuration (`apps/ai-service/.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DIARIZATION_MODEL` | `pyannote/speaker-diarization-community-1` | Pretrained Hugging Face diarization pipeline |
| `DIARIZATION_DEVICE` | `cpu` | Execution device (`cpu`, `mps`, `cuda`) |
| `HF_TOKEN` | *(empty)* | Hugging Face access token required for gated Pyannote models |

### Requirements & Access Restrictions

1. `pyannote/speaker-diarization-community-1` (and `pyannote/speaker-diarization-3.1`) are **gated models on Hugging Face** — you must accept their licence terms on Hugging Face and provide `HF_TOKEN` in `apps/ai-service/.env`.
2. Recent `pyannote.audio` + `torch` releases are heavy dependencies and may require **Python 3.10+** (this dev venv is currently Python 3.9.6).
3. If `pyannote.audio` is not installed or `HF_TOKEN` is missing, `POST /diarize` returns a clear **HTTP 503** error and **never** substitutes fake/dummy speaker IDs.

### Role Identification & Human Corrections

- Role identification (`app/services/role_identification.py`) is strictly separated from diarization.
- Without explicit self-identification or verified channel metadata, speakers default to **`UNKNOWN`**.
- Authorised reviewers can override roles via `PATCH /api/recordings/:id/speakers/:speakerId/role` (`SM`, `GK`, or `UNKNOWN`). The original AI-assigned role fields are preserved separately.

### New Phase 4 Endpoints

- `POST /diarize` (AI Service)
- `POST /api/recordings/:id/diarize` (Backend API)
- `GET /api/recordings/:id/diarization` (Backend API)
- `PATCH /api/recordings/:id/speakers/:speakerId/role` (Backend API)

## Phase 5 — Operational Information & Event Extraction

### Supported Entities

- `MASTER_PN` (distinct from `GATE_PN`)
- `GATE_PN`
- `TRAIN_NUMBER`
- `LC_GATE_NUMBER`
- `DIRECTION` (`UP` / `DN` only when explicitly stated)
- `STATION_NAME` and `STATION_CODE` (when explicitly spoken; separate from user-uploaded metadata)

### Supported Event Categories

`GATE_CLOSURE_INSTRUCTION`, `GATE_CLOSED_CONFIRMATION`, `GATE_OPENING_PERMISSION`, `GATE_OPENED_CONFIRMATION`, `TRAIN_PASSAGE_STATEMENT`, `TRAIN_CANCELLATION_STATEMENT`, `PREVIOUS_TRAIN_NOT_PASSED_STATEMENT`, `GATE_RE_CLOSURE_INSTRUCTION`, `GATE_RE_CLOSED_CONFIRMATION`, `PN_COMMUNICATED`, `OTHER_OPERATIONAL_COMMUNICATION`, `UNKNOWN`.

### Extraction Architecture

- `apps/ai-service/app/services/extraction_service.py` runs `deterministic-multilingual-v1` (Hindi / English / Hinglish, spoken number-word & Devanagari digit normalisation on a separate working string — original transcript/evidence text is never modified).
- Does **not** invent missing values, fake confidence scores (`confidence: null`), or guess SM/GK roles from sentence text.
- Does **not** perform transaction reconstruction, scenario classification, or railway compliance evaluation (deferred to Phase 6+).
- Human corrections via `PATCH /api/events/:eventId` preserve `originalAiSnapshot` and append entries to `humanCorrections[]`.

### New Phase 5 Endpoints

- `POST /extract` (AI Service)
- `POST /api/recordings/:id/extract` (Backend API)
- `GET /api/recordings/:id/extraction` (Backend API)
- `GET /api/recordings/:id/events` (Backend API)
- `GET /api/events/:eventId` (Backend API)
- `PATCH /api/events/:eventId` (Backend API — audited human correction)

## Phase 6 — Transaction Reconstruction & Event Correlation

### Correlation Strategy (`apps/api/src/services/transactionReconstructor.ts`)

- Deterministic multi-signal correlation strictly scoped to a single recording (never merges events across recordings).
- **Hard anti-merge rules:** never merges events with different `trainNumber`, different `gateNumber`, or conflicting `direction` (`UP` vs `DN`).
- **Confidence scoring (`0.0 – 1.0`, or `null` for single-event groups):**
  - Exact train number match (`+0.35`), exact gate number match (`+0.25`), exact direction match (`+0.15`), instruction↔confirmation pairing (`+0.20`), chronological sequence (`+0.10`), compatible speaker turn (`+0.10`), explicit contextual reference (`+0.10`).
  - Bands: `>= 0.70` **STRONG**, `0.40 – 0.69` **POSSIBLE**, `< 0.40` **AMBIGUOUS**.
- **Ambiguity safety:** standalone `PN_COMMUNICATED` events attach only when a single compatible active transaction exists; otherwise they remain `UNASSIGNED`.
- No final scenario classification or railway compliance verdicts are performed in Phase 6.

### New Phase 6 Endpoints

- `POST /api/recordings/:id/reconstruct-transactions`
- `GET /api/recordings/:id/transactions`
- `GET /api/recordings/:id/unassigned-events`
- `GET /api/transactions`
- `GET /api/transactions/:transactionId`
- `PATCH /api/transactions/:transactionId` *(audited human review & event reassignment)*

## Phase 7 — Six-Scenario Identification & Classification

All six scenarios are stored in `apps/api/src/config/scenarioDefinitions.ts` as **versioned, PROVISIONAL definitions** (`1.0.0-provisional`) pending verification against approved G&SR, SWR, and local operating instructions:

1. `NORMAL_CLOSURE_NORMALLY_OPEN` *(requires verified `gateNormalState = NORMALLY_OPEN`)*
2. `PREVIOUS_TRAIN_NOT_PASSED` *(requires explicit statement; never inferred from missing passage)*
3. `TRAIN_MOVEMENT_CANCELLED` *(communicated statement only; not official cancellation verification)*
4. `CLOSURE_CONFIRMATION_NORMALLY_CLOSED` *(requires verified `gateNormalState = NORMALLY_CLOSED`)*
5. `RECLOSURE_AFTER_PERMITTED_OPENING` *(uses explicit re-closure or prior same-gate opening permission)*
6. `PERMISSION_TO_OPEN_GATE` *(distinct from physical gate-opened confirmation)*

Scenario classification is strictly separate from Phase 8 compliance evaluation (`confidence: null`, no compliance verdicts, no timing rules).

### New Phase 7 Endpoints

- `GET /api/scenarios`
- `POST /api/transactions/:transactionId/classify`
- `GET /api/transactions/:transactionId/classification`
- `POST /api/recordings/:id/classify-transactions`
- `PATCH /api/transactions/:transactionId/classification/review` *(audited reviewer override)*

## Phase 8 — Railway Compliance Rule Engine

Deterministic, configurable, versioned rule engine (`apps/api/src/services/complianceEngine.ts`) — **no LLM decision-making**.

- Supports `VERIFIED`, `PROVISIONAL`, and `INACTIVE` rule versions with full source metadata (`sourceDocument`, `sourceVersion`, `sourceSection`, `sourcePage`, `effectiveFrom/Until`).
- **Provisional rules NEVER emit definitive `COMPLIANT` or `POTENTIAL_DEVIATION` verdicts** — they always downgrade checks to `REVIEW_REQUIRED`.
- **No official railway rules are invented or seeded**; if no `VERIFIED` rule exists, evaluation returns `NOT_EVALUATED`.
- Opt-in checks per verified rule: required events, chronological sequence (timestamps), speaker roles (`UNKNOWN` → `REVIEW_REQUIRED`), Master/Gate PN presence & optional equality, and configurable timing bounds.

### New Phase 8 Endpoints

- `POST /api/transactions/:transactionId/evaluate-compliance`
- `GET /api/transactions/:transactionId/compliance`
- `POST /api/recordings/:id/evaluate-compliance`
- `GET /api/compliance-results`
- `GET /api/compliance-results/:resultId`
- `GET /api/railway-rules`
- `GET /api/railway-rules/:ruleId`
- `POST /api/railway-rules` *(creates `PROVISIONAL` / `INACTIVE`; blocks direct `VERIFIED` creation until RBAC)*
- `PATCH /api/railway-rules/:ruleId` *(creates new immutable version; blocks `PROVISIONAL → VERIFIED` promotion until RBAC)*

### Source-Cited Rules

See [docs/compliance-sources.md](docs/compliance-sources.md) for the full source registry.

- Downloaded source: Southern Railway G&SR Chapter XVI (`docs/sources/`), clauses **SR 16.03(iii)(a)(ii)(1)** and **SR 16.03(iii)(a)(iii)(2)**.
- Official Problem Statement (`docs/sources/problem-statement.md`): Source **S-02**, including the provisional 110–130 s timing window (`PS-TIMING-120S-PROV`).
- Seeded rules (PROVISIONAL, enabled): `SR-16.03-NI-TEL-PN-NO`, `SR-16.03-NI-TEL-PN-NC`, `PS-TIMING-120S-PROV`.
- Commands (from `apps/api`):
  - `npm run rules:seed` — seed/refresh source-cited rules (idempotent; versions on change)
  - `npm run rules:verify -- --rule <ID> --verified-by "<name>" --evidence "<doc + clause>" --confirm` — authorised promotion to VERIFIED
  - `npm run users:seed` — seed initial `ADMIN`, `REVIEWER`, and `VIEWER` accounts (passwords from env vars or generated randomly and printed once)
  - `npm run test:compliance` — compliance engine tests against the sourced rules (synthetic transcripts)

## Phase 9 — RBAC, Human Review Queue, Dashboard, Reports & Audit Logs

- **Roles (server-enforced via JWT):**
  - `ADMIN`: Full access (users, recording deletion, railway rules, audit logs, exports).
  - `REVIEWER`: Upload/process recordings, correct AI results, evaluate compliance, submit review decisions, export PDF/CSV.
  - `VIEWER`: Read-only access to dashboards, recordings, transactions, and reports (blocked from modifications, rule edits, and restricted exports with HTTP `403`).
- **Key Phase 9 Endpoints:**
  - Auth & Users: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET/POST /api/auth/users`, `PATCH /api/auth/users/:id`
  - Dashboard & Search: `GET /api/dashboard/stats`, `GET /api/dashboard/search`
  - Review Queue: `GET /api/review-queue`, `POST /api/review-queue/sync`, `GET /api/review-queue/:id`, `PATCH /api/review-queue/:id`
  - Reports & Exports: `GET /api/reports/daily-summary`, `GET /api/reports/gate-wise`, `GET /api/reports/transactions/:transactionId`, `GET /api/reports/transactions/:transactionId/pdf`, `GET /api/reports/summary/pdf`, `GET /api/reports/export/csv`
  - Audit & Notifications: `GET /api/audit-logs`, `GET /api/notifications`, `POST /api/notifications/read-all`, `PATCH /api/notifications/:id/read`
- **Security Note:** Set a strong `JWT_SECRET` in `apps/api/.env` before running in production. Public registration is disabled.

## Architecture

See [docs/architecture.md](docs/architecture.md) for the full architecture overview and Mermaid diagram.

## Prerequisites

- Node.js (v20+) and npm
- Python 3.9+
- MongoDB (local instance or MongoDB Atlas URI)

## Installation

### 1. Backend (`apps/api`)

```bash
cd apps/api
npm install
cp .env.example .env
```

Edit `apps/api/.env` and set your `MONGODB_URI` (local MongoDB or MongoDB Atlas connection string).

### 2. AI Service (`apps/ai-service`)

```bash
cd apps/ai-service
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

### 3. Frontend (`apps/web`)

```bash
cd apps/web
npm install
cp .env.example .env
```

## Running Each Service Independently

From the repository root, run each service in its own terminal:

```bash
# Terminal 1 — Node.js Backend API (http://localhost:5000)
npm run dev:api

# Terminal 2 — Python FastAPI AI Service (http://localhost:8000)
npm run dev:ai

# Terminal 3 — React Frontend (http://localhost:5173)
npm run dev:web
```

Or run directly inside each app directory:

- `cd apps/api && npm run dev`
- `cd apps/ai-service && .venv/bin/uvicorn app.main:app --reload --port 8000`
- `cd apps/web && npm run dev`

## Health Endpoints

| Service | Method & Path | URL |
| :--- | :--- | :--- |
| Backend API | `GET /api/health` | `http://localhost:5000/api/health` |
| MongoDB Status | `GET /api/health/db` | `http://localhost:5000/api/health/db` |
| AI Service Status (via API) | `GET /api/health/ai` | `http://localhost:5000/api/health/ai` |
| AI Service Direct | `GET /health` | `http://localhost:8000/health` |

## Build & Typecheck

```bash
npm run typecheck:api && npm run build:api
npm run typecheck:web && npm run build:web
```
