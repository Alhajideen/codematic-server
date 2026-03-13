# System Design: Codematic Data Platform

This document describes the architecture of the event ingestion, persistence, and LLM-driven persona pipeline, with emphasis on N+1 query risks, Cloud Run strategy, and data consistency when the LLM worker fails.



## 1. N+1 query risks in this implementation

### Where the system is safe today

- **Persistence worker:** One message → one `insertEvent` (single INSERT). No per-item loop over events in the message.
- **Context worker (persona):** One trigger message = one `(tenant_id, user_id)`. For each trigger we run exactly:
  - One `getLastEventsForUser(tenantId, userId, 50)` (single SELECT),
  - One LLM call,
  - One `upsertPersona(...)` (single INSERT/UPDATE).
  So there is no N+1 in the current persona path: one logical “user” per message, one query for events, one write for persona.

- **Dev events stream:** A single tenant-scoped query per poll (last N events by `tenant_id`, or `id > lastId`). No per-user or per-event query loop.

### Where N+1 could appear (and how to avoid it)

1. **Batch persona computation**  
   If we added an endpoint or job that “recompute personas for all users in a tenant” and implemented it as:
   - Query: “list distinct `user_id` for tenant” (1 query),
   - Then for each `user_id`: `getLastEventsForUser` + LLM + `upsertPersona` (N queries + N LLM calls),  
   we would introduce a classic N+1: 1 + N event fetches (and N persona writes).

   **Mitigation:** Keep “one trigger per user” via Pub/Sub or Cloud Tasks (one message per `(tenant_id, user_id)`). The worker stays single-user-per-request. For batch jobs, emit one message per user instead of one batch request that loops over users.

2. **Future “events with user info” or “personas with last event” APIs**  
   If we added an API that returns events (or personas) and then, for each row, ran an extra query to fetch related data (e.g. user profile or last event), we would get N+1.

   **Mitigation:** Use a single query with JOINs or a batched fetch (e.g. one query for all relevant user IDs), instead of one query per row in the application loop.

3. **SSE / events stream per user**  
   If the dev events stream were changed to “stream events per user” and we did one query per user per poll, we would get N+1.

   **Mitigation:** Keep the stream tenant-scoped (one query per poll with `tenant_id` and optional `id > lastId`), or use a batched query that returns all needed users’ events in one go.

### Summary

- Current implementation avoids N+1 by design: one message → one user → one event fetch and one persona write.
- Any new feature that iterates over a list (users, events, etc.) and runs a query per item must be designed with a single batched query or one message per item (processed in separate requests) so that we never loop with a query inside the loop.

---

## 2. Strategy for API and workers on Google Cloud Run

### Service split

| Service              | Role on Cloud Run        | Trigger                | Scaling / lifecycle   |
|----------------------|---------------------------|------------------------|------------------------|
| **Ingestion API**    | HTTP service              | Incoming `POST /api/v1/events` | Scale on request count; min instances 0 or 1 |
| **Persistence worker** | HTTP service (push target) | Pub/Sub push from `user-events` subscription | Scale on request count (each message = one HTTP POST); min 0 |
| **Context worker**   | HTTP service (push target) | Pub/Sub push from `persona-triggers` (or Cloud Tasks) | Scale on request count; min 0; longer timeout for LLM |

All three are **stateless**: no in-memory queue, no local disk dependency for correctness. State lives in Pub/Sub, Cloud SQL, and (for idempotency) the configured store (e.g. Redis or Cloud SQL table).

### Why separate services

- **Isolation:** Ingestion stays fast and independent of DB or LLM latency. Persistence and persona computation can fail or be slow without blocking ingestion.
- **Scaling:** Each service scales on its own load (ingestion vs. message rate vs. LLM call rate). The context worker can have a higher timeout and more CPU/memory for Vertex AI.
- **Deployment:** Deploy and roll back API and workers independently.

### Pub/Sub and Cloud Run

- **Ingestion API** only publishes to the `user-events` topic; it does not subscribe.
- **Persistence worker** is the push endpoint for a subscription on `user-events`. Cloud Run is given the subscription’s push URL; Pub/Sub delivers each message as an HTTP POST. The worker returns 200 only after a successful (or duplicate) insert so that failed processing causes redelivery.
- **Context worker** is the push endpoint for `persona-triggers` (or is invoked by Cloud Tasks). Same pattern: 200 only after persona is computed and written; 500 on failure so the message/task is retried.

### Configuration notes

- Each service gets its own Cloud Run service name and URL. Subscription push URLs point to these URLs.
- Use the same Cloud SQL instance and credentials (via Secret Manager or env) for the API (if it needs DB for idempotency) and for both workers. The API does not write events to the DB; only the persistence worker does.
- Set appropriate timeouts: higher for the context worker (LLM latency); lower for ingestion and persistence.

---

## 3. Data consistency when the LLM worker fails mid-process

### Guarantees we want

- **Event data:** Once an event is committed in `user_events`, it is the source of truth. Persona computation does not change event data.
- **Persona data:** We only want to write a persona row when we have a valid (or fallback) LLM result. We must not leave partial or corrupt persona state if the LLM or the worker fails.

### How the context worker behaves

1. **Read:** Load last 50 events for `(tenant_id, user_id)` in one query. No partial “persona in progress” is written before this.
2. **LLM:** Call Vertex AI (with internal retries and backoff). If the client eventually returns a fallback (e.g. “Unknown” persona), we still treat that as success and pass it to the next step.
3. **Write:** Only after we have a persona object (success or fallback), we call `upsertPersona(...)`. That is a single INSERT … ON CONFLICT DO UPDATE keyed by `(tenant_id, user_id)`.

So the worker does **not** write to the database until the LLM step has completed (success or fallback). There is no “half-written” persona.

### If the LLM or worker fails

- **Failure before or during LLM call:** The handler does not call `upsertPersona`. The handler throws or returns 500. The Pub/Sub (or Cloud Tasks) delivery is **not** acknowledged, so the message is redelivered. On redelivery we run the same flow again: read events (unchanged), call LLM again, then upsert. No duplicate event writes; no partial persona write.
- **Failure after LLM, before or during upsert:** For example, Cloud SQL is temporarily unavailable. The handler throws, returns 500, and the message is redelivered. We run again: read events, call LLM again (same input → same output), then upsert when DB is back. We might call the LLM twice for the same trigger; that is acceptable. The upsert is idempotent, so the final state is correct.
- **Worker crash or timeout:** Same as above: no ack → redelivery → full re-run. No partial state is left in the DB.

### Idempotency and duplicates

- **Events:** Idempotency is at persistence (`tenant_id` + `event_id` unique). Duplicate Pub/Sub delivery causes a no-op insert (ON CONFLICT DO NOTHING) and we still ack.
- **Persona:** One row per `(tenant_id, user_id)`; we upsert. So repeated triggers for the same user overwrite the same row with the latest result. No “duplicate” personas; at most redundant LLM calls on retries.

### Summary

- **Event consistency:** Unaffected by LLM or context worker failures; events are written only by the persistence worker, which is separate.
- **Persona consistency:** We only write after we have an LLM result (or fallback). Failures cause non-ack and retry; retries re-run the full pipeline (read → LLM → write). No mid-process partial writes; idempotent upsert keeps final state correct under redelivery.
