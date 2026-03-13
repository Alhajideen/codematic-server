/**
 * Fetch last N events for a user (doc §6.3 Step 3.1). Tenant-scoped query only.
 */

const { sequelize } = require('../../database/models').default
const { QueryTypes } = require('sequelize')

/**
 * @param {string} tenantId - Required; every query must be scoped by tenant
 * @param {string} userId
 * @param {number} limit - Default 50 for persona context
 * @returns {Promise<Array<object>>} - Events oldest-first for LLM
 */
async function getLastEventsForUser(tenantId, userId, limit = 50) {
  if (!tenantId || !userId) {
    throw new Error('tenantId and userId are required')
  }

  const sql = `
    SELECT
      "tenant_id"     AS "tenantId",
      "user_id"       AS "userId",
      "event_id"      AS "eventId",
      "event_type"    AS "eventType",
      "timestamp"     AS "timestamp",
      "properties"    AS "properties"
    FROM "user_events"
    WHERE "tenant_id" = :tenantId
      AND "user_id" = :userId
    ORDER BY "timestamp" DESC
    LIMIT :limit;
  `

  const eventsDesc = await sequelize.query(sql, {
    replacements: { tenantId, userId, limit },
    type: QueryTypes.SELECT
  })

  // Return oldest-first for the LLM (reverse of DESC).
  return eventsDesc.slice().reverse()
}

module.exports = { getLastEventsForUser }
