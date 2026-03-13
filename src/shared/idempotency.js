/**
 * Idempotency semantics for the data platform (see docs/DATA_PLATFORM_IMPLEMENTATION_GUIDE.md §7).
 * Same (tenant_id, event_id) must not be processed twice at ingestion or persistence.
 */

const { IDEMPOTENCY_KEY_HEADER } = require('./event-schema')

/**
 * Resolves the idempotency key for a request: body.event_id or Idempotency-Key header.
 * @param {object} req - Express request (body, headers)
 * @returns {string|null} - Idempotency key or null if missing
 */
function getIdempotencyKey(req) {
  const bodyKey = req.body?.event_id
  if (bodyKey != null && String(bodyKey).trim() !== '') {
    return String(bodyKey).trim()
  }
  const headerKey = req.get(IDEMPOTENCY_KEY_HEADER)
  if (headerKey != null && String(headerKey).trim() !== '') {
    return String(headerKey).trim()
  }
  return null
}

/**
 * Composite key for idempotency store: (tenant_id, event_id).
 * @param {string} tenantId
 * @param {string} eventIdOrKey
 * @returns {string}
 */
function idempotencyCompositeKey(tenantId, eventIdOrKey) {
  return `${tenantId}:${eventIdOrKey}`
}

module.exports = {
  getIdempotencyKey,
  idempotencyCompositeKey,
  IDEMPOTENCY_KEY_HEADER
}
