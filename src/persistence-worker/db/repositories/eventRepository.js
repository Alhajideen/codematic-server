/**
 * Event repository — tenant-scoped access to user_events (doc §5.2, §8.2).
 * All queries include tenant_id; never build a query without it.
 */

const { sequelize } = require('../../../database/models').default
const { QueryTypes } = require('sequelize')

/**
 * Insert one event. Unique on (tenant_id, event_id); on conflict treat as duplicate.
 * @param {object} params - { tenantId, userId, eventId, eventType, timestamp, properties }
 * @returns {Promise<{ inserted: boolean }>} - inserted: false if duplicate
 */
async function insertEvent(params) {
  const { tenantId, userId, eventId, eventType, timestamp, properties } = params
  if (!tenantId || !eventId) {
    throw new Error('tenantId and eventId are required')
  }

  const sql = `
    INSERT INTO "user_events" (
      "tenant_id",
      "user_id",
      "event_id",
      "event_type",
      "timestamp",
      "properties"
    )
    VALUES (
      :tenantId,
      :userId,
      :eventId,
      :eventType,
      :timestamp,
      :properties
    )
    ON CONFLICT ("tenant_id", "event_id") DO NOTHING
    RETURNING id;
  `

  const replacements = {
    tenantId,
    userId,
    eventId,
    eventType,
    timestamp,
    // Store as JSONB in Postgres; stringify so Sequelize can escape it safely.
    properties: JSON.stringify(properties ?? {})
  }

  // For Postgres, results is an array of rows; duplicate insert => empty array.
  const results = await sequelize.query(sql, {
    replacements,
    type: QueryTypes.INSERT
  })

  // QueryTypes.INSERT returns [results, metadata] for some dialects, or just metadata for others.
  let inserted = false
  if (Array.isArray(results)) {
    const [rows, metadata] = results
    if (Array.isArray(rows)) {
      inserted = rows.length > 0
    } else if (metadata && typeof metadata.rowCount === 'number') {
      inserted = metadata.rowCount > 0
    }
  } else if (results && typeof results.rowCount === 'number') {
    inserted = results.rowCount > 0
  } else {
    // Fallback: if we got here without clear metadata, assume insert succeeded.
    inserted = true
  }

  return { inserted }
}

module.exports = { insertEvent }
