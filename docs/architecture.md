# System Architecture

## 1. Overall Architecture

The **Railway Compliance Monitor** is a monorepo composed of three independent applications communicating over HTTP/JSON, with MongoDB used by the main backend for persistence.

```mermaid
flowchart TD
    FE["Frontend (apps/web)\nReact + TypeScript + Vite + Tailwind"]
    API["Node.js / Express API (apps/api)\nTypeScript + Mongoose + Zod"]
    DB[("MongoDB\nLocal or Atlas")]
    AI["Python / FastAPI AI Service (apps/ai-service)\nUvicorn + Pydantic"]

    FE -->|"HTTP / JSON (Axios)"| API
    API -->|"Mongoose"| DB
    API -->|"HTTP / JSON"| AI
```

## 2. Responsibilities of Each Application

### Frontend (`apps/web`)
- Provides the enterprise web interface for authorised railway users.
- Houses navigation, dashboard shell, and future views for recordings, transactions, compliance reports, review queue, and settings.
- Uses a centralised Axios client configured via `VITE_API_BASE_URL`.
- **Never communicates directly with the Python AI service.**

### Main Backend (`apps/api`)
- Acts as the single application API consumed by the frontend.
- Validates environment configuration and incoming requests (Zod).
- Manages MongoDB connectivity (Mongoose).
- Exposes health checks (`GET /api/health`, `GET /api/health/db`, `GET /api/health/ai`).
- Communicates with the Python AI service on behalf of the frontend with timeouts and graceful error handling.
- Will house authentication, RBAC, recording metadata, job tracking, deterministic compliance rule evaluation, review workflow, and reporting in later phases.

### AI Processing Service (`apps/ai-service`)
- Runs independently on Python + FastAPI + Uvicorn + Pydantic.
- Currently exposes only `GET /health` in Phase 1.
- Keeps heavy audio and ML dependencies out of the Node.js API process.

## 3. Service Communication Pattern

```text
Frontend (http://localhost:5173)
   |
   v  (VITE_API_BASE_URL=http://localhost:5000)
Node.js / Express API (http://localhost:5000)
   |
   |---- MongoDB (MONGODB_URI)
   |
   v  (AI_SERVICE_URL=http://localhost:8000)
Python / FastAPI AI Service (http://localhost:8000)
```

## 4. Where MongoDB Is Used

- Only the Node.js API (`apps/api`) connects to MongoDB via Mongoose (`src/config/db.ts`).
- Both local MongoDB instances and MongoDB Atlas are supported via the `MONGODB_URI` environment variable.
- No railway operational schemas are created in Phase 1; collections (`Users`, `Recordings`, `Transcripts`, `Speakers`, `OperationalEvents`, `Transactions`, `RailwayRules`, `ComplianceResults`, `ReviewQueue`, `Reports`, `GateConfigurations`, `AuditLogs`) will be designed in later phases.

## 5. Future Audio Processing Integration

In later phases, audio processing modules will be added inside `apps/ai-service/app/services/`:

- Audio format conversion and segmentation (FFmpeg)
- Speech-to-text transcription with timestamps
- Speaker diarization and SM/GK role attribution
- Structured information and communication event extraction (train number, gate number, UP/DOWN direction, Master PN, Gate PN, instructions, confirmations, cancellations, permissions)

The Node.js backend will invoke these endpoints and persist structured outputs in MongoDB while preserving references to original audio recordings and transcripts.

## 6. Why Compliance Logic Is Separate from AI Extraction

- **AI extraction** is probabilistic and deals with converting noisy audio conversations into structured events (e.g., utterances, train numbers, gate numbers, Master/Gate PNs, timestamps).
- **Compliance evaluation** must be deterministic, auditable, and grounded in approved railway rules (G&SR, SWR, and local operating instructions).
- Separating extraction from rule evaluation prevents an LLM or AI model from independently declaring a railway violation, enables configurable timing thresholds (e.g., editable timing windows), and routes uncertain or incomplete evidence cleanly to the human review queue.
