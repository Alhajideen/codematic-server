/**
 * Vertex AI client for persona generation (doc §6.3 Step 3.3). Gemini 1.5 Pro/Flash; retry with backoff.
 */

const gcpConfig = require('../../config/gcp')

/**
 * Call Vertex AI generateContent; exponential backoff on 429/5xx (doc §6.3).
 * @param {{ system: string, user: string }} prompt - From promptBuilder
 * @returns {Promise<object>} - Parsed persona JSON { persona, segments, confidence, reasoning }
 */
async function generatePersona(prompt) {
  const { model, location } = gcpConfig.vertexAi
  if (!gcpConfig.projectId) {
    return { persona: 'Unknown', segments: [], confidence: 0, reasoning: 'Vertex AI not configured' }
  }
  // TODO: use @google-cloud/vertexai or REST; retry with backoff (1s, 2s, 4s… cap 60s, max 5)
  return { persona: 'Unknown', segments: [], confidence: 0, reasoning: 'Not implemented' }
}

module.exports = { generatePersona }
