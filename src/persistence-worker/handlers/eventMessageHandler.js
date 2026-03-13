/**
 * Handler for Pub/Sub push messages (doc §5.2 Step 2.2).
 * Parse message, persist event, ack only after insert/conflict; nack on transient error.
 */

const { persistEvent } = require('../services/persistEvent')

/**
 * Handle one Pub/Sub push message. Body is base64-encoded JSON event.
 * @param {object} message - { data: base64?, attributes? }
 * @returns {Promise<{ ack: boolean }>}
 */
async function handleEventMessage(message) {
  let body
  try {
    const raw = message?.data
    body = raw ? JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) : message
  } catch (e) {
    // Bad payload — ack to avoid redelivery
    return { ack: true }
  }
  await persistEvent(body)
  return { ack: true }
}

module.exports = { handleEventMessage }
