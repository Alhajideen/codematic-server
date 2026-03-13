/**
 * Idempotency store for ingestion API (doc §4.2 Step 1.5, §7.1).
 * Check/set (tenant_id, event_id_or_key); TTL 24–72h. Implement with Redis or Cloud SQL.
 */

const { idempotencyCompositeKey } = require('../../shared/idempotency')

// In-memory placeholder; replace with Redis or DB
const store = new Map()

const TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const cleanupInterval = 60 * 60 * 1000 // 1 hour

function cleanup() {
  const now = Date.now()
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt < now) store.delete(key)
  }
}
setInterval(cleanup, cleanupInterval)

/**
 * @param {string} tenantId
 * @param {string} eventIdOrKey
 * @returns {Promise<{ found: boolean, response?: object }>}
 */
async function get(tenantId, eventIdOrKey) {
  const key = idempotencyCompositeKey(tenantId, eventIdOrKey)
  const entry = store.get(key)
  if (!entry) return { found: false }
  if (entry.expiresAt < Date.now()) {
    store.delete(key)
    return { found: false }
  }
  return { found: true, response: entry.response }
}

/**
 * @param {string} tenantId
 * @param {string} eventIdOrKey
 * @param {object} response - Stored response for duplicate requests
 */
async function set(tenantId, eventIdOrKey, response) {
  const key = idempotencyCompositeKey(tenantId, eventIdOrKey)
  store.set(key, {
    response,
    expiresAt: Date.now() + TTL_MS
  })
}

module.exports = { get, set }
