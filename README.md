# AI-Based Interview — System Design & Architecture

## System Design & Architecture

### 1. High-Level Architecture

The platform pairs a **Next.js 16 real-time client** with an **Express 5 + Socket.IO backend** that runs an **in-process BullMQ worker** for post-interview evaluation. Live audio streams through Deepgram (`nova-3`), conversational turns and reports use **Gemini (`gemini-3.5-flash-lite`) with OpenAI fallback**, coding exercises execute via **Judge0**, and Redis coordinates transient session state and job queues alongside durable MongoDB storage.

![AI-Based Interview High-Level System Architecture](docs/images/system-architecture.jpg)

<details>
<summary>View Mermaid source</summary>

```mermaid
flowchart TB
    User["Candidate Browser (Mic + Monaco Editor + TTS)"]

    subgraph FE["Frontend (Next.js 16 + React 19 - Vercel)"]
        UI["App Router Pages (/dashboard, /interview/[id], /report)"]
        Redux["Redux Toolkit + socketMiddleware.ts"]
        Audio["useMeydaTelemetry (16kHz PCM + Meyda)"]
        Failover["interviewBackend.ts + authBackend.ts (Failover)"]
    end

    subgraph BE["Backend API (Express 5 + Socket.IO - Render / Docker)"]
        HTTP["HTTP API (/api/interviews, /health, /ready)"]
        WS["Socket.IO (audio:stream, meyda_telemetry, coding)"]
        Coding["Coding Services (Assign, Draft, Verify)"]
        Worker["In-Process BullMQ Worker (interview-process, c=5)"]
        RecWorker["Recording Worker (interview-processing)"]
        KeepAlive["Keep-Alive Ping (14 min)"]
    end

    subgraph Data["Data & Queue Layer"]
        Mongo["MongoDB (Interview, CodeSubmission, CandidateReport)"]
        Redis["Redis (transcript, telemetry, code, BullMQ)"]
    end

    subgraph External["External Services"]
        Deepgram["Deepgram (nova-3 STT)"]
        Gemini["Gemini (gemini-3.5-flash-lite - Primary)"]
        OpenAI["OpenAI (gpt-4o-mini / gpt-4o - Fallback)"]
        Judge0["Judge0 (JS / Python / C++)"]
        R2["Cloudflare R2 (Optional WAV)"]
    end

    User --> UI
    UI --> Redux
    Audio --> Redux
    UI --> Failover
    Failover -->|"HTTPS (/ready probe)"| HTTP
    Redux -->|"WSS (Socket.IO)"| WS
    HTTP --> Mongo
    HTTP -->|"Enqueue generate-report"| Redis
    WS -->|"16kHz linear16 PCM"| Deepgram
    WS --> Redis
    WS --> Coding
    WS -->|"1. Primary"| Gemini
    WS -.->|"2. Fallback"| OpenAI
    Coding --> Judge0
    Coding --> Mongo
    Worker --> Redis
    Worker --> Mongo
    Worker -->|"1. Primary"| Gemini
    Worker -.->|"2. Fallback (gpt-4o)"| OpenAI
    RecWorker -.->|"Optional WAV upload"| R2
    KeepAlive -.-> HTTP
```

</details>

### 2. Core Component Responsibilities

| Layer | Component / File | Responsibility |
| --- | --- | --- |
| App Routing | `frontend/src/app/` | Landing, dashboard, session creation, setup, live interview, and report pages |
| Real-Time Middleware | `frontend/src/store/middleware/socketMiddleware.ts` | Manages WebSocket lifecycle, buffers non-audio emits on disconnect, plays AI responses via browser `speechSynthesis`, routes coding/sandbox events |
| Audio & Telemetry | `frontend/src/hooks/useMeydaTelemetry.ts` | Captures `16 kHz` audio, extracts `rms`, `spectralCentroid`, and `zcr` via Meyda, streams `Int16` PCM chunks (`ScriptProcessorNode(4096)`) over `audio:stream` |
| API Failover Clients | `frontend/src/lib/interviewBackend.ts`, `authBackend.ts` | Probes `/ready` (`3s` timeout; caches `10s` healthy / `2s` unhealthy) and fails over across primary and backup origins on `502/503/504` |
| API Entrypoint | `backend/src/main.ts` | Validates `DEEPGRAM_API_KEY`, connects MongoDB, loads `interview.worker.js`, attaches Socket.IO with CORS allowlist, exposes `/health` and `/ready`, runs 14-min keep-alive pings |
| HTTP Layer | `backend/src/routes/interview.routes.ts`, `controller/interview.controller.ts` | Session creation (Multer PDF + `pdfjs-dist` + Zod), session termination & job enqueue, history (limit 20), status, and report retrieval |
| Live Interview Socket | `backend/src/socket/interview.handler.ts` | Room-per-`interviewId`, bounded 8-chunk audio buffer while Deepgram connects, `12s` silence question-repeat timer, serialized `interviewerQueue`, closing-phase handling |
| Live Coding Socket | `backend/src/socket/interviewCoding.handler.ts` | Server-controlled coding start/countdown with `5 min` closing reserve, draft persistence, Judge0 sample-input execution (`sandbox_execute`), and submission trigger |
| Interviewer LLM | `backend/src/services/interviewAssistant.service.ts` | Builds strict role/JD/resume/coding prompt, calls **Gemini primary → OpenAI fallback**, validates `{ text, action }` via Zod, applies `ensureFollowUpQuestion()` guardrail |
| Coding Services | `backend/src/services/codingAssignment.service.ts`, `codingSubmission.service.ts` | Selects from curated problem bank (JS `63`, Python `71`, C++ `54`), skips 15-min sessions, verifies private tests on Judge0, stores unique `(interviewId, problemId)` outcome |
| Async Report Pipeline | `backend/src/queues/interview.queue.ts`, `workers/interview.worker.ts` | BullMQ `interview-process` queue (`attempts: 3`, exponential backoff `5s`), concurrency `5`, Gemini primary → OpenAI `gpt-4o` fallback → deterministic `buildFallbackReport()`, cleans up Redis lists |
| Recording Queue | `backend/src/queues/interview.queue.ts` | Separate `interview-processing` BullMQ worker that uploads base64 WAV audio to Cloudflare R2 via `@aws-sdk/client-s3` |

### 3. End-to-End Pipelines

![Live Interview Loop & Post-Interview Evaluation Pipeline](docs/images/interview-pipeline.jpg)

#### A. Real-Time Interview & Live Coding Flow

- **Audio & STT:** Browser captures 16 kHz mono audio, streams binary `Int16` PCM via `audio:stream`, and emits Meyda telemetry (`rms`, `spectralCentroid`, `zcr`) via `meyda_telemetry`.
- **Deepgram Buffer:** While Deepgram (`nova-3`, `linear16`, `16 kHz`) is connecting, up to `8` audio chunks are buffered in memory before forwarding.
- **Turn Serialization:** Final transcripts are appended to `interview:{id}:transcript` in Redis and processed sequentially by `interviewerQueue` using the last `20` turns so responses stay ordered.
- **Live Coding Transition:** For `30`/`50`-min interviews, the AI interviewer may emit `action: "start_coding"` (triggering `Coding:auto_start_requested`). Only `submit_coding` (or timeout/end finalization) evaluates private tests via Judge0 and sets `solved`, `attempted`, or `timed_out`.

#### B. Async Post-Interview Report Pipeline

- `POST /api/interviews/:interviewId/end` finalizes any active coding session, sets `status: "processing"`, and enqueues `generate-report` on `interview-process` (`3` attempts, `5s` exponential backoff).
- `interview.worker.ts` loads Redis lists (`telemetry`, `transcript`, `code`) + durable MongoDB `CodeSubmission` records, aggregates acoustic telemetry, synthesizes a structured report (Gemini → OpenAI `gpt-4o` → `buildFallbackReport()`), normalizes fields via `normalizeCandidateReport()`, persists `CandidateReport`, marks interview `status: "completed"`, and deletes the ephemeral Redis lists.

<details>
<summary>View Mermaid source</summary>

```mermaid
sequenceDiagram
    actor C as Candidate
    participant FE as Next.js Client
    participant BE as Express + Socket.IO
    participant DG as Deepgram (nova-3)
    participant R as Redis / BullMQ
    participant LLM as Gemini / OpenAI
    participant J0 as Judge0
    participant DB as MongoDB

    C->>FE: Start interview (mic enabled)
    FE->>BE: WSS audio:stream (16kHz Int16 PCM) + meyda_telemetry
    BE->>DG: Forward PCM stream
    DG-->>BE: Final transcript
    BE->>R: RPUSH transcript & telemetry lists
    BE->>LLM: Last 20 turns (Gemini primary, OpenAI fallback)
    LLM-->>BE: JSON { text, action }
    BE-->>FE: ai_transcript (spoken via SpeechSynthesis)

    opt Live coding (30 / 50 min interviews)
        FE->>BE: sandbox_execute / submit_coding
        BE->>J0: Run sample or verify private tests
        J0-->>BE: Execution result
        BE->>DB: Persist CodeSubmission (attempted|solved|timed_out)
    end

    C->>FE: End interview
    FE->>BE: POST /api/interviews/:id/end
    BE->>DB: Set status = processing
    BE->>R: Enqueue generate-report (interview-process)
    R-->>BE: Worker picks job (concurrency 5)
    BE->>R: Read telemetry, transcript, code history
    BE->>DB: Read durable CodeSubmission records
    BE->>LLM: Evaluate (Gemini -> OpenAI gpt-4o -> fallback)
    LLM-->>BE: Structured JSON report
    BE->>DB: Save CandidateReport & set status = completed
    BE->>R: DEL ephemeral interview lists
    FE->>BE: GET /api/interviews/:id/report
```

</details>

### 4. Data Model & Redis Live Keyspace

![MongoDB Data Model & Redis Live Keyspace](docs/images/data-model-erd.jpg)

<details>
<summary>View Mermaid source</summary>

```mermaid
erDiagram
    INTERVIEW ||--o{ CODE_SUBMISSION : verifies
    INTERVIEW ||--|| CANDIDATE_REPORT : evaluated_by
    INTERVIEW ||--o{ VOICE_METRICS : schema_defined

    INTERVIEW {
        ObjectId _id PK
        string candidateId
        string roleTitle
        array targetSkills
        string resumeText
        string jobDescription
        string difficultyMode
        number durationMinutes
        boolean enableSandbox
        array allowedLanguages
        object codingAssignment
        string codingDraft
        string codingLanguage
        string codingStatus
        string status
    }

    CODE_SUBMISSION {
        ObjectId _id PK
        string interviewId FK
        string problemId
        string language
        number languageId
        string sourceCode
        string submissionStatus
        string executionStatus
        object testSummary
        number timeSpentSeconds
    }

    CANDIDATE_REPORT {
        ObjectId _id PK
        string interviewId FK
        number overallScore
        string recommendation
        string executiveSummary
        object technicalEvaluation
        object communicationEvaluation
        array questionBreakdown
        array redFlags
        array recommendedFollowUps
    }

    VOICE_METRICS {
        ObjectId _id PK
        string interviewId FK
        number rms
        number spectralCentroid
        number zcr
        number timestamp
    }
```

</details>

- **Unique Submission Guard:** `CodeSubmission` enforces a compound unique index on `{ interviewId: 1, problemId: 1 }`.
- **Ephemeral Redis Keyspace:** `interview:{id}:transcript`, `interview:{id}:telemetry` (`24h` TTL), and `interview:{id}:code` (sandbox run history) are deleted after report persistence.

### 5. Frontend Routing & Failover Architecture

| Route | Purpose |
| --- | --- |
| `/` | Entry / landing screen |
| `/dashboard` | Candidate dashboard & interview history |
| `/interview` | Create a new interview session (role, JD, skills, difficulty, duration, optional PDF) |
| `/interview/[id]/setup` | Microphone check, AudioContext init, and Socket.IO setup |
| `/interview/[id]` | Live interview session (transcripts, TTS, audio visualizer, Monaco coding sandbox) |
| `/interview/[id]/report` | Post-interview AI evaluation report view |

- **Dual-Backend Failover:** `authBackend.ts` targets `NEXT_PUBLIC_BACKEND_API` / `NEXT_PUBLIC_AUTH_BACKUP_API`; `interviewBackend.ts` targets `NEXT_PUBLIC_SOCKET_URL` / `NEXT_PUBLIC_BACKEND_BACKUP_API` with `/ready` caching (`10s` healthy / `2s` unhealthy) and `GET`-only failover on `502/503/504`.
- **Deployment:** `docker-compose.yml` runs `redis` (`noeviction` policy for BullMQ), `backend` (bind-mounted for dev), and `frontend`. Render deployments use a `14`-minute keep-alive ping interval in `main.ts`.

### 6. Implementation & Hardening Notes

A few code-level details to be aware of when working on or deploying this repo:

- **LLM Provider Order:** Both `interviewAssistant.service.ts` and `interview.worker.ts` currently call **Gemini (`gemini-3.5-flash-lite`) first** and fall back to **OpenAI** (`gpt-4o-mini` for live turns, `gpt-4o` for reports). The worker also includes a deterministic `buildFallbackReport()` if both providers fail.
- **Duplicate/Misleading Lines in Worker:** `backend/src/workers/interview.worker.ts` contains a duplicate `JSON.parse` on lines 257–259 and logs `"Gemini failed"` inside the `openaiError` catch block.
- **Unused Report Service:** `backend/src/services/reportGenerator.service.ts` is currently bypassed by `interview.worker.ts` and contains a comma-operator typo when stringifying `audioTelemetryAverage` on line 69.
- **Judge0 Client Split:** `interviewCoding.handler.ts` posts directly to `JUDGE0_URL` without `X-RapidAPI-Key`, whereas the older `sandbox.service.ts` targets RapidAPI with `JUDGE0_API_KEY`.
- **Docker Compose User:** `frontend` runs with `user: "root"` in `docker-compose.yml`, overriding the Dockerfile's non-root `node` user.
- **In-Process Worker:** `interview.worker.ts` runs inside the API process after MongoDB connects; for heavier production load, extract both BullMQ workers into dedicated worker services.
- **Auth & Access Control:** Interview HTTP endpoints and Socket.IO handshakes currently trust `candidateId` / `interviewId` without server-side JWT verification.
