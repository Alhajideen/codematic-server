/**
 * Handler for persona trigger (Pub/Sub or Cloud Tasks) (doc §6).
 * Aggregate last 50 events, call Vertex AI, store user_personas.
 */

const { getLastEventsForUser } = require('../services/aggregationService')
const { buildPersonaPrompt } = require('../llm/promptBuilder')
const { generatePersona } = require('../llm/vertexClient')
const { upsertPersona } = require('../db/personaRepository')

/**
 * Process one trigger: compute persona for (tenant_id, user_id).
 * @param {object} payload - { tenant_id, user_id }
 * @returns {Promise<{ success: boolean }>}
 */
async function handlePersonaTrigger(payload) {
  const tenantId = payload?.tenant_id
  const userId = payload?.user_id
  if (!tenantId || !userId) {
    return { success: false }
  }
  const events = await getLastEventsForUser(tenantId, userId, 50)
  const prompt = buildPersonaPrompt(events)
  const persona = await generatePersona(prompt)

  await upsertPersona({
    tenantId,
    userId,
    persona,
    eventCount: events.length
  })
  return { success: true }
}

module.exports = { handlePersonaTrigger }
