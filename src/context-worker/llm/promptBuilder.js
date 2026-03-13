/**
 * Build prompt for Vertex AI (doc §6.3 Step 3.2). Event log -> user/marketing analyst prompt.
 */

/**
 * @param {Array<object>} events - Last N events (oldest first)
 * @returns {{ system: string, user: string }}
 */
function buildPersonaPrompt(events) {
  const system = 'You are a marketing analyst. Output only valid JSON with no markdown or extra text.'
  const user = `Given this event log for one user, produce a structured JSON profile with: "persona" (e.g. "High-intent buyer", "At-risk of churn"), "segments" (array of strings), "confidence" (0-1), "reasoning" (short string). Event log:\n${JSON.stringify(events)}`
  return { system, user }
}

module.exports = { buildPersonaPrompt }
