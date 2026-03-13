
## AI-First Workflow

---

## AI-First Workflow

### Complex prompts used to architect the system

The following are representative prompts that could be used to drive the design and implementation of this system. They are illustrative of an AI-first workflow, not verbatim user input.

1. **"Design a multi-tenant event ingestion pipeline that accepts high throughput, never blocks the API on database writes, and guarantees exactly-once processing per event. Assume GCP (Pub/Sub, Cloud SQL, Cloud Run). Document the flow from HTTP request to event stored and where idempotency is enforced at each layer."**  
   This prompt leads to the three-stage design: API → Pub/Sub → persistence worker, with idempotency at ingestion (idempotency key store), at persistence (unique on `tenant_id` + `event_id`), and at persona (upsert by `tenant_id` + `user_id`).

2. **"After events are persisted, we need to compute a user persona via an LLM using the last N events. The LLM call can be slow and rate-limited. Propose an architecture where the persistence layer does not wait for the LLM, the LLM runs in a separate worker, and failed LLM runs can be retried without corrupting data or duplicating side effects."**  
   This drives the second topic (`persona-triggers`), the context worker as a separate service, and the rule: only write persona after a successful LLM response, with retries at the message/task layer.

3. **"We want to run the ingestion API and both workers (persistence and context/LLM) on Google Cloud Run. Describe how to split services, how Pub/Sub push subscriptions should target them, and how to keep the system stateless and safe under retries and redelivery."**  
   This yields the Cloud Run strategy below: three deployables, push endpoints, no local state, and idempotent handlers.

### One instance of AI “spaghetti” and correction

**Scenario:** An early design suggested having the **ingestion API** call the **persistence worker** over HTTP after publishing to Pub/Sub, to “ensure the event is written before returning 202.” That would couple the API to the worker’s availability and latency, and duplicate the role of Pub/Sub (which already guarantees delivery and retries).

**Correction:** The API only validates the request, checks idempotency, and publishes to Pub/Sub; it then returns 202 immediately. Persistence is the sole responsibility of the persistence worker, which subscribes via Pub/Sub push. The API never talks to the worker directly. This keeps the pipeline decoupled and avoids spaghetti (synchronous API → worker → DB) in favor of a clean async flow: API → Pub/Sub → worker → DB.

---