/**
 * Fetch last N events for a user (doc §6.3 Step 3.1). Tenant-scoped query only.
 */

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
  // Placeholder: real impl queries user_events WHERE tenant_id = $1 AND user_id = $2 ORDER BY timestamp DESC LIMIT $3
  return []
}

module.exports = { getLastEventsForUser }
