/**
 * Shared types, validation, and constants for ingestion, persistence, and context workers.
 * See docs/DATA_PLATFORM_IMPLEMENTATION_GUIDE.md §3.
 */

const eventSchema = require('./event-schema')
const tenant = require('./tenant')
const idempotency = require('./idempotency')

module.exports = {
  ...eventSchema,
  tenant,
  idempotency
}
