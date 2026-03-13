# Data Platform: Event Ingestion, Personas & Segments — End-to-End Implementation Guide

A step-by-step planning guide for building a multi-tenant, high-concurrency event ingestion system with LLM-driven user personas/segments, using GCP services and modular code. **Planning stage only — no code.**

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [GCP Services Map](#2-gcp-services-map)
3. [Modular Code Structure](#3-modular-code-structure)
4. [Phase 1: Event Ingestion API (High Concurrency)](#4-phase-1-event-ingestion-api-high-concurrency)
5. [Phase 2: Data Persistence](#5-phase-2-data-persistence)
6. [Phase 3: Context Worker (Reliable Processing)](#6-phase-3-context-worker-reliable-processing)
7. [Idempotency Strategy](#7-idempotency-strategy)
8. [Tenant Isolation Strategy](#8-tenant-isolation-strategy)
9. [Bonus: BigQuery Analytics Pipeline](#9-bonus-bigquery-analytics-pipeline)
10. [Deployment & Scaling](#10-deployment--scaling)
11. [Checklist Summary](#11-checklist-summary)

---

## 1. Architecture Overview

**Flow (high level):**

```
Clients → Event Ingestion API (Express) → Pub/Sub Topic (events)
                                                    ↓
                                    Push Subscription → Context Worker (Cloud Run)
                                                    ↓
                                    Publish to “processed” topic (optional)
                                                    ↓
Subscriber (same or separate) → Cloud SQL / Firestore (event store)
                                                    ↓
                                    (Bonus) BigQuery export for analytics
```

**Design principles:**

- **Decouple ingestion from storage:** API only validates and publishes to Pub/Sub; persistence and persona generation happen asynchronously.
- **Tenant-first:** Every path carries `tenant_id`; storage and queries are always scoped by tenant.
- **Idempotent by event ID:** One event ID is processed exactly once across retries and concurrent requests.
- **Modular services:** Ingestion API, persistence subscriber, and context worker can be developed and deployed independently.

---

## 2. GCP Services Map

| Requirement | GCP Service | Role |
|-------------|-------------|------|
| High-throughput event ingestion | **Cloud Pub/Sub** | Message broker; absorb bursts, no dropped events at API layer |
| Event persistence | **Cloud SQL (PostgreSQL)** or **Firestore** | Primary event store; query by `user_id` + `tenant_id` |
| Async persona generation | **Cloud Run** (worker) + **Pub/Sub push** or **Cloud Tasks** | Run aggregation + LLM call with retries |
| LLM for personas/segments | **Vertex AI** (Gemini 1.5 Pro/Flash) | Generate structured JSON profile from event log |
| Analytics (bonus) | **BigQuery** | Raw/aggregated analytics; export from Pub/Sub or DB |
| Secrets & config | **Secret Manager** + **Env vars** | API keys, DB URLs, tenant configs |
| Observability | **Cloud Logging**, **Cloud Monitoring** | Logs, metrics, alerts |

**Why Pub/Sub before DB:**

- Handles traffic spikes without blocking the API.
- Decouples “accept event” from “store” and “process,” enabling independent scaling and retries.
- At-least-once delivery + your idempotency layer gives exactly-once processing semantics.

---

## 3. Modular Code Structure

Keep these areas separate so you can test, scale, and replace them independently.

### 3.1 Monorepo / Multi-Package Layout (Recommended)

```
codematic-server/
├── packages/
│   ├── ingestion-api/          # Express app: validate, publish to Pub/Sub
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   ├── middlewares/
│   │   │   ├── services/       # Pub/Sub publish, idempotency check
│   │   │   ├── config/
│   │   │   └── lib/
│   │   └── package.json
│   │
│   ├── persistence-worker/     # Subscriber: Pub/Sub → Cloud SQL/Firestore
│   │   ├── src/
│   │   │   ├── handlers/
│   │   │   ├── db/             # Repositories, migrations
│   │   │   ├── services/
│   │   │   └── config/
│   │   └── package.json
│   │
│   ├── context-worker/         # Subscriber: aggregate events, call Vertex AI
│   │   ├── src/
│   │   │   ├── handlers/
│   │   │   ├── services/       # Aggregation, LLM client, retry logic
│   │   │   ├── llm/            # Vertex AI client, prompt building
│   │   │   └── config/
│   │   └── package.json
│   │
│   └── shared/                 # Shared types, validation, constants
│       ├── src/
│       │   ├── event-schema.js
│       │   ├── tenant.js
│       │   └── idempotency.js
│       └── package.json
```

If you prefer a single codebase, mirror the same logical modules under `src/` (e.g. `src/ingestion/`, `src/persistence/`, `src/context-worker/`, `src/shared/`).

**This repo uses the single-codebase layout:** `src/shared/`, `src/ingestion/`, `src/persistence-worker/`, `src/context-worker/`, with entrypoints `src/bin/www.js` (API), `src/bin/persistence-worker.js`, and `src/bin/context-worker.js`.

### 3.2 Module Responsibilities

- **Ingestion API:** HTTP endpoint, validation, tenant resolution, idempotency key check, publish to Pub/Sub. No direct DB writes for event payload.
- **Persistence worker:** Consume from Pub/Sub, idempotent insert into Cloud SQL/Firestore (by event_id + tenant_id), optional BigQuery sink.
- **Context worker:** Consume from same or another topic (e.g. after persistence); aggregate last N events per user per tenant; call Vertex AI; store persona/segment JSON; retry with backoff.
- **Shared:** Event payload shape, tenant_id validation, idempotency key semantics, env/config helpers.

---

## 4. Phase 1: Event Ingestion API (High Concurrency)

### 4.1 Goals

- Single high-throughput endpoint that accepts JSON user events.
- No event loss under burst: publish to Pub/Sub quickly, return 202 or 200.
- Every request tied to a tenant; idempotency by event ID (or idempotency key).

### 4.2 Steps

**Step 1.1 — Define event contract (in `shared`):**

- Document the canonical event shape: e.g. `event_id`, `tenant_id`, `user_id`, `event_type` (e.g. `page_view`, `button_click`, `purchase`), `timestamp`, `properties` (flexible JSON).
- Require `event_id` (or a separate idempotency key) and `tenant_id` on every request.
- Add validation rules (max payload size, allowed event types, required fields).

**Step 1.2 — Create Pub/Sub topic:**

- Create one topic, e.g. `user-events`, for raw events.
- Optionally add a dead-letter topic for messages that fail after max retries (later).

**Step 1.3 — Implement ingestion endpoint:**

- Route: e.g. `POST /api/v1/events` or `POST /api/v1/tenants/:tenantId/events`.
- Middleware: extract/validate `tenant_id` (from path, header, or JWT). Reject if missing or invalid.
- Middleware: validate body against shared event schema; reject invalid payloads with 400.
- Idempotency: check a store (Redis or Cloud SQL table) for `(tenant_id, event_id)` or `(tenant_id, idempotency_key)`. If present, return 200 with same response (no publish). If absent, proceed.
- Publish: serialize event to JSON, publish to `user-events` topic. Message attributes: include `tenant_id`, `event_id`, `user_id` for filtering/routing if needed.
- Response: 202 Accepted with `event_id` (and optionally message_id). On publish failure, return 503 and do not mark idempotency as consumed so client can retry.

**Step 1.4 — Concurrency and scaling:**

- Run API on Cloud Run (or GKE) with min instances > 0 if you need low latency; allow autoscaling on request count.
- Use a single Pub/Sub publisher client per process (or a small pool); Pub/Sub handles batching and throughput.
- Optionally add a per-tenant rate limit (e.g. in-memory or Redis) to protect downstream, but avoid blocking acceptance of events; prefer backpressure at the worker level (Pub/Sub).

**Step 1.5 — Idempotency storage:**

- Decide store: Redis (fast, TTL) or Cloud SQL table `idempotency_keys(tenant_id, event_id_or_key, created_at)` with unique constraint.
- On first request for an event_id: insert idempotency record, then publish. On duplicate: return success without publishing.
- Set TTL or retention policy so old idempotency keys can be purged (e.g. 24–72 hours).

---

## 5. Phase 2: Data Persistence

### 5.1 Goals

- Store every event in Cloud SQL (PostgreSQL) or Firestore.
- Fast lookup by `(tenant_id, user_id)`; support “last N events” for the context worker.
- Schema and queries prevent cross-tenant data leakage.

### 5.2 Option A: Cloud SQL (PostgreSQL)

**Step 2.1 — Schema design:**

- Table: `user_events` (or per-tenant tables if you really need physical separation; usually one table with tenant_id is enough).
- Columns: `id` (bigint/serial), `tenant_id`, `user_id`, `event_id` (unique per tenant), `event_type`, `timestamp`, `properties` (jsonb), `created_at`.
- Unique constraint: `(tenant_id, event_id)` to enforce idempotency at DB level.
- Indexes:
  - `(tenant_id, user_id, timestamp DESC)` — for “last 50 events per user”.
  - `(tenant_id, event_id)` — for duplicate check and lookups by event_id.
- Optionally partition by `tenant_id` or by time (e.g. monthly) if volume is very high.

**Step 2.2 — Persistence worker:**

- Subscribe to `user-events` via push subscription (to a Cloud Run service URL) or pull in a long-running process.
- For each message: parse body, read `tenant_id`, `event_id`, `user_id`, etc.
- In a transaction: try insert into `user_events`. If unique constraint on `(tenant_id, event_id)` fails, treat as duplicate and ack message (idempotent).
- Always ack only after successful insert (or after confirming duplicate). On transient error, nack so Pub/Sub redelivers.
- Use connection pooling and keep DB credentials in Secret Manager.

**Step 2.3 — Tenant isolation in queries:**

- Every query must include `WHERE tenant_id = $1` (parameterized). No query should run without tenant_id.
- Use a repository layer that always accepts `tenantId` and injects it into all queries.
- Consider Row Level Security (RLS) in PostgreSQL: policy that restricts rows to `current_setting('app.tenant_id')` so even raw SQL cannot cross tenants.

### 5.3 Option B: Firestore

- Collection structure: e.g. `tenants/{tenant_id}/users/{user_id}/events/{event_id}` so that all reads are naturally scoped by tenant and user.
- Use `event_id` as document ID for idempotent writes (set with merge or create).
- For “last 50 events per user,” query the user’s subcollection ordered by `timestamp` descending, limit 50.
- Persistence worker: same as above — consume from Pub/Sub, write to Firestore by tenant/user/event_id, then ack.

### 5.4 Recommendation

- Prefer **Cloud SQL (PostgreSQL)** if you need complex queries, joins, or RLS, and to align with your existing Sequelize stack.
- Use **Firestore** if you want automatic scaling and document-oriented access by tenant/user with simple queries.

---

## 6. Phase 3: Context Worker (Reliable Processing)

### 6.1 Goals

- Event-driven: run when there is “work” (e.g. new event for a user or batch of events).
- For a given user in a tenant: load last 50 events, call Vertex AI (Gemini), get structured persona/segment JSON, store it.
- Robust retries with exponential backoff for rate limits and transient LLM failures.
- No double processing of the same trigger (idempotency at “run” level — see below).

### 6.2 Triggering Strategies

**Option A — Pub/Sub push to Cloud Run (recommended):**

- Second topic, e.g. `persona-triggers`, or reuse `user-events` with a second subscription.
- If reusing `user-events`: push subscription points to context-worker URL. Worker receives message, extracts `tenant_id` + `user_id`, enqueues “compute persona for (tenant_id, user_id)” (e.g. via Cloud Tasks to the same worker with a deduplication key) and acks the Pub/Sub message quickly.
- If separate topic: persistence worker, after writing an event, publishes a small message to `persona-triggers` with `tenant_id` and `user_id`. Context worker runs on that.

**Option B — Cloud Tasks only:**

- Ingestion or persistence layer enqueues a Cloud Task per (tenant_id, user_id) with a task name that includes tenant_id and user_id (and optionally time window). Use task name as deduplication key so the same task is not duplicated within a window.
- Worker HTTP endpoint: receives task, loads last 50 events, calls LLM, stores result.

**Option C — Scheduled + queue:**

- Periodically (e.g. Cloud Scheduler) enqueue “pending” (tenant_id, user_id) into Cloud Tasks; worker processes them. Less real-time but simpler.

Recommendation: **Pub/Sub push to Cloud Run** for the event path, with **Cloud Tasks** for the actual “aggregate + LLM” step so you get deduplication and retry in one place.

### 6.3 Steps for the Context Worker

**Step 3.1 — Aggregate last 50 events:**

- Input: `tenant_id`, `user_id` (from Pub/Sub or Cloud Tasks payload).
- Query: from `user_events` (or Firestore), `WHERE tenant_id = ? AND user_id = ? ORDER BY timestamp DESC LIMIT 50`. Use parameterized queries and repository that always scopes by tenant.
- Return ordered list of events (e.g. oldest first for the LLM).

**Step 3.2 — Build LLM request:**

- Use shared module to format event log (e.g. JSON array or compact text).
- System prompt: define role (e.g. “You are a marketing analyst”) and output format (strict JSON: persona label, segment tags, confidence, reasoning snippet).
- User prompt: “Given this event log for one user, produce a structured JSON profile: persona (e.g. High-intent buyer, At-risk of churn), segments (list), and optional fields.”
- Use Vertex AI Gemini 1.5 Pro or Flash; call generateContent with JSON output instruction.

**Step 3.3 — Call Vertex AI with retry:**

- Implement a small client that calls Vertex AI API (REST or SDK).
- Retry logic: on 429 (rate limit) or 5xx or network error, retry with exponential backoff (e.g. 1s, 2s, 4s, … cap at 60s), max 5 attempts. Use jitter to avoid thundering herd.
- On success: parse JSON from response, validate against expected schema, then persist.

**Step 3.4 — Store result:**

- Table (e.g. `user_personas`): `tenant_id`, `user_id`, `computed_at`, `persona_json` (jsonb), `event_count`, optional `event_id_range` for traceability.
- Unique constraint or upsert key: `(tenant_id, user_id)` so you keep one current profile per user (or add versioning if you need history).
- All inserts/updates must include `tenant_id`; use same repository pattern as events.

**Step 3.5 — Idempotency for the worker:**

- For Cloud Tasks: use task name = `f(tenant_id, user_id, window)` (e.g. hour window) so the same user in the same window is not processed twice.
- Optional: before calling LLM, check if you already have a recent persona for this (tenant_id, user_id) (e.g. computed in last 5 minutes) and skip if so, to save cost.

**Step 3.6 — Deploy worker:**

- Package as Docker image; deploy to Cloud Run. Endpoint: e.g. `POST /` or `POST /process`.
- For Pub/Sub push: endpoint must accept POST with Pub/Sub message format; parse message, enqueue Cloud Task or process inline; return 200 to ack.
- Set min instances = 0 for cost; set max concurrency and CPU/memory so one request can complete the LLM call comfortably. Configure timeouts greater than LLM latency.

---

## 7. Idempotency Strategy

### 7.1 At Ingestion (API)

- Client sends `event_id` (or `Idempotency-Key` header) and `tenant_id`.
- Before publishing to Pub/Sub, check idempotency store for `(tenant_id, event_id)`.
  - If found: return 200 with stored response (e.g. same `event_id`), do not publish again.
  - If not found: insert into idempotency store, publish once, then return 202 with `event_id`.
- Store response and TTL (e.g. 24–72 hours) so duplicate requests within the window get the same response.

### 7.2 At Persistence (Worker)

- Use `(tenant_id, event_id)` as natural idempotency key.
- Insert into `user_events` with unique constraint on `(tenant_id, event_id)`.
- On conflict (duplicate event_id): do nothing, ack message — event already stored.
- Never process the same message twice for insert; ack only after successful insert or conflict.

### 7.3 At Context Worker

- Use Cloud Tasks with a task name that encodes `tenant_id` + `user_id` + optional time bucket. Same name = same task = at-most-once execution in the window.
- Optional: before running expensive LLM call, check `user_personas` for recent row for (tenant_id, user_id) and skip if fresh.

### 7.4 Summary

- **Ingestion:** Idempotency key store (Redis or DB) + single publish per key.
- **Persistence:** DB unique constraint on (tenant_id, event_id) + ack only after insert/conflict.
- **Context:** Task deduplication name + optional “already computed” check.

---

## 8. Tenant Isolation Strategy

### 8.1 At the API

- Require `tenant_id` on every request (path, header, or JWT claim). Validate against a list of allowed tenants or a tenants table.
- Reject requests with missing or invalid `tenant_id` (401/403).
- Attach `tenant_id` to every Pub/Sub message (attribute and/or in payload).

### 8.2 In the Database (Cloud SQL)

- **Schema:** Every table that holds tenant data has `tenant_id` (and ideally a composite primary key or unique constraint that includes it).
- **Queries:** All SELECT/UPDATE/DELETE include `WHERE tenant_id = $1` with parameter from the request/context. Use a repository or query helper that never builds a query without tenant_id.
- **RLS (optional but strong):** Enable Row Level Security on `user_events` and `user_personas`. Policy: `tenant_id = current_setting('app.tenant_id')`. Set `app.tenant_id` at the start of each request from the authenticated tenant. This guarantees no query can ever see another tenant’s data even if application code is wrong.

### 8.3 In the Context Worker

- Parse `tenant_id` from the message or task payload; do not trust any other source for tenant.
- When querying events or personas, always pass `tenant_id` into the repository; never build a query that could return multiple tenants.
- Logs: include tenant_id in structured logs; avoid logging raw event payloads that might contain PII.

### 8.4 In Firestore (if used)

- Structure as `tenants/{tenant_id}/...` so that all reads are scoped by tenant. Use Firestore security rules to enforce that clients (if any) can only read their tenant’s data.

---

## 9. Bonus: BigQuery Analytics Pipeline

### 9.1 Options

**Option A — Pub/Sub to BigQuery:**

- Create a subscription that writes directly to BigQuery (Dataflow template or BigQuery subscription). Raw events land in a table; no need to write from your app.

**Option B — ETL from Cloud SQL:**

- Scheduled job (Cloud Scheduler + Cloud Run or Dataflow): query `user_events` (with tenant_id in query), export to GCS or stream into BigQuery. Use partitioned tables by date and tenant_id for efficient queries.

**Option C — Dual write from persistence worker:**

- After writing to Cloud SQL, publish to a second topic `analytics-events`; separate subscriber or BigQuery subscription loads into BigQuery. Keeps analytics load off the main DB.

### 9.2 Schema in BigQuery

- Table: e.g. `events` with columns matching your event model; partition by `event_date`, cluster by `tenant_id`, `user_id`. This optimizes tenant-scoped and user-scoped analytics.

---

## 10. Deployment & Scaling

### 10.1 Ingestion API

- Deploy to **Cloud Run** (or GKE). Use IAM for service identity; grant “Pub/Sub Publisher” and access to Secret Manager.
- Autoscale on request count; set max instances high enough for expected bursts. Rely on Pub/Sub to absorb spikes.

### 10.2 Persistence Worker

- **Option 1:** Cloud Run service with Pub/Sub push subscription. Scale by number of incoming messages; increase max instances if ack latency grows.
- **Option 2:** Long-running process on GKE or Compute Engine with pull subscription; scale by adding more subscribers (partition by attribute if needed).

### 10.3 Context Worker

- Cloud Run with push from Pub/Sub and/or Cloud Tasks. Scale with concurrent requests; tune CPU/memory and timeout for LLM calls. Consider limiting concurrency per worker to avoid Vertex AI rate limits and use queue depth to scale out.

### 10.4 Security

- Service-to-service: use IAM and signed requests (Pub/Sub push, Cloud Tasks). No API keys in URLs.
- DB: use Cloud SQL IAM auth or private IP and secrets in Secret Manager; restrict to VPC if possible.
- Vertex AI: enable API and use workload identity (Cloud Run service account) for the context worker.

---

## 11. Checklist Summary

Use this as a quick verification list.

- [ ] **Event contract** defined in shared module (event_id, tenant_id, user_id, event_type, timestamp, properties).
- [ ] **Pub/Sub topic** created for raw events; optional dead-letter topic.
- [ ] **Ingestion API** validates tenant_id and body; checks idempotency store; publishes to Pub/Sub; returns 202 with event_id.
- [ ] **Idempotency store** (Redis or Cloud SQL) for (tenant_id, event_id); TTL/retention policy set.
- [ ] **Persistence worker** subscribes to events; inserts into Cloud SQL (or Firestore) with (tenant_id, event_id) unique; acks only after insert/conflict.
- [ ] **Schema** optimized for (tenant_id, user_id, timestamp) and (tenant_id, event_id); RLS considered.
- [ ] **Context worker** triggered by Pub/Sub or Cloud Tasks; loads last 50 events per (tenant_id, user_id); calls Vertex AI with retry and backoff; stores persona JSON.
- [ ] **Retry logic** for Vertex AI: exponential backoff with jitter; max attempts; handle 429 and 5xx.
- [ ] **Idempotency** at all three layers: API (key store), persistence (unique constraint), context (task name / deduplication).
- [ ] **Tenant isolation**: tenant_id required and validated; every DB query scoped by tenant_id; RLS optional.
- [ ] **BigQuery** (bonus): export path defined (Pub/Sub→BQ or ETL from DB); table partitioned and clustered.
- [ ] **Deployment**: Cloud Run (or GKE) for API and workers; IAM and Secret Manager configured; observability (logging, metrics) in place.

---

This guide is modular and step-by-step: you can implement Phase 1 first (ingestion + Pub/Sub), then Phase 2 (persistence), then Phase 3 (context worker), and add BigQuery and RLS as you go. Each phase can be developed and tested in isolation with mocks or emulators (e.g. Pub/Sub emulator, local Postgres) before connecting to real GCP resources.
