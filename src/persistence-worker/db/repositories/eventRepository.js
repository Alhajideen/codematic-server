/**
 * Event repository — tenant-scoped access to user_events (doc §5.2, §8.2).
 * All queries include tenant_id; never build a query without it.
 */

/**
 * Insert one event. Unique on (tenant_id, event_id); on conflict treat as duplicate.
 * @param {object} params - { tenantId, userId, eventId, eventType, timestamp, properties }
 * @returns {Promise<{ inserted: boolean }>} - inserted: false if duplicate
 */
async function insertEvent(params) {
  const { tenantId, userId, eventId, eventType, timestamp, properties } = params
  // Placeholder: real impl uses Sequelize or raw SQL with parameterized query
  // INSERT INTO user_events (tenant_id, user_id, event_id, event_type, timestamp, properties)
  // VALUES ($1, $2, $3, $4, $5, $6)
  // ON CONFLICT (tenant_id, event_id) DO NOTHING RETURNING id
  if (!tenantId || !eventId) {
    throw new Error('tenantId and eventId are required')
  }
  return { inserted: true }
}

module.exports = { insertEvent }
