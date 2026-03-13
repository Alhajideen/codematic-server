/**
 * Persona repository — tenant-scoped access to user_personas (doc §6.3 Step 3.4, §8.2).
 * Stores the latest persona JSON per (tenant_id, user_id).
 */

const { sequelize } = require('../../database/models').default
const { QueryTypes } = require('sequelize')

/**
 * Upsert persona for (tenantId, userId).
 * @param {object} params - { tenantId, userId, persona, eventCount }
 * @returns {Promise<void>}
 */
async function upsertPersona(params) {
  const { tenantId, userId, persona, eventCount } = params
  if (!tenantId || !userId) {
    throw new Error('tenantId and userId are required')
  }

  const sql = `
    INSERT INTO "user_personas" (
      "tenant_id",
      "user_id",
      "computed_at",
      "persona_json",
      "event_count"
    )
    VALUES (
      :tenantId,
      :userId,
      NOW(),
      :personaJson,
      :eventCount
    )
    ON CONFLICT ("tenant_id", "user_id")
    DO UPDATE SET
      "computed_at" = EXCLUDED."computed_at",
      "persona_json" = EXCLUDED."persona_json",
      "event_count" = EXCLUDED."event_count";
  `

  const replacements = {
    tenantId,
    userId,
    // Store persona as JSONB; stringify for safe parameter binding.
    personaJson: JSON.stringify(persona),
    eventCount: eventCount ?? 0
  }

  await sequelize.query(sql, {
    replacements,
    type: QueryTypes.INSERT
  })
}

/**
 * Get persona for (tenantId, userId). Tenant-scoped.
 * @param {string} tenantId
 * @param {string} userId
 * @returns {Promise<{ tenantId: string, userId: string, computedAt: Date, persona: object, eventCount: number } | null>}
 */
async function getPersona(tenantId, userId) {
  if (!tenantId || !userId) {
    throw new Error('tenantId and userId are required')
  }

  const sql = `
    SELECT
      "tenant_id"   AS "tenantId",
      "user_id"     AS "userId",
      "computed_at" AS "computedAt",
      "persona_json" AS "persona",
      "event_count" AS "eventCount"
    FROM "user_personas"
    WHERE "tenant_id" = :tenantId AND "user_id" = :userId
    LIMIT 1;
  `
  const rows = await sequelize.query(sql, {
    replacements: { tenantId, userId },
    type: QueryTypes.SELECT
  })
  const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null
  if (!row) return null
  return {
    tenantId: row.tenantId,
    userId: row.userId,
    computedAt: row.computedAt,
    persona: typeof row.persona === 'object' ? row.persona : (typeof row.persona === 'string' ? JSON.parse(row.persona) : {}),
    eventCount: row.eventCount ?? 0
  }
}

module.exports = { upsertPersona, getPersona }

