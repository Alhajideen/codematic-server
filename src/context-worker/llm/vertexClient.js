/**
 * Vertex AI client for persona generation (doc §6.3 Step 3.3). Gemini 1.5 Pro/Flash; retry with backoff.
 */

const gcpConfig = require('../../config/gcp')
const { VertexAI } = require('@google-cloud/vertexai')

let vertexClient = null

function getModel() {
  const { projectId, vertexAi } = gcpConfig
  if (!projectId) return null
  if (!vertexClient) {
    vertexClient = new VertexAI({
      project: projectId,
      location: vertexAi.location
    })
  }
  return vertexClient.getGenerativeModel({
    model: vertexAi.model
  })
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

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

  const generativeModel = getModel()
  if (!generativeModel) {
    return { persona: 'Unknown', segments: [], confidence: 0, reasoning: 'Vertex AI client not available' }
  }

  const maxAttempts = 5
  let delayMs = 1000

  // Always instruct the model to return strict JSON.
  const userPrompt = `${prompt.user}

Respond ONLY with a strict JSON object matching this TypeScript type:
{ "persona": string; "segments": string[]; "confidence": number; "reasoning": string }`

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await generativeModel.generateContent({
        contents: [
          {
            role: 'system',
            parts: [{ text: prompt.system }]
          },
          {
            role: 'user',
            parts: [{ text: userPrompt }]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json'
        }
      })

      const response = await result.response
      const candidate = response?.candidates?.[0]
      const part = candidate?.content?.parts?.[0]
      const text = part?.text ?? '{}'

      let parsed
      try {
        parsed = JSON.parse(text)
      } catch (e) {
        return {
          persona: 'Unknown',
          segments: [],
          confidence: 0,
          reasoning: `Failed to parse Vertex AI JSON response for model ${model} in ${location}.`
        }
      }

      return {
        persona: parsed.persona ?? 'Unknown',
        segments: Array.isArray(parsed.segments) ? parsed.segments : [],
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0,
        reasoning: parsed.reasoning ?? ''
      }
    } catch (err) {
      const status = err?.code || err?.status
      const retriableStatuses = [429, 500, 502, 503, 504]
      const retriable = retriableStatuses.includes(status)

      if (!retriable || attempt === maxAttempts) {
        return {
          persona: 'Unknown',
          segments: [],
          confidence: 0,
          reasoning: `Vertex AI call failed after ${attempt} attempt(s): ${err?.message || String(err)}`
        }
      }

      const jitter = Math.floor(Math.random() * 200)
      // eslint-disable-next-line no-await-in-loop
      await sleep(delayMs + jitter)
      delayMs = Math.min(delayMs * 2, 60000)
    }
  }

  return { persona: 'Unknown', segments: [], confidence: 0, reasoning: 'Vertex AI retry loop exited unexpectedly' }
}

module.exports = { generatePersona }
