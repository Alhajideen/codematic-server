/**
 * Event ingestion module (doc §3.2, §4).
 * HTTP endpoint, validation, tenant resolution, idempotency, publish to Pub/Sub.
 * No direct DB writes for event payload.
 */

const eventsRouter = require('./routes/events')

module.exports = {
  eventsRouter
}
