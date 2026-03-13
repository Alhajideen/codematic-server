/**
 * Persist one event from Pub/Sub message into Cloud SQL/Firestore (doc §5.2).
 * Idempotent: on (tenant_id, event_id) conflict, treat as duplicate and ack.
 */

const eventRepository = require('../db/repositories/eventRepository')

/**
 * @param {object} message - Decoded Pub/Sub message body { event_id, tenant_id, user_id, event_type, timestamp, properties? }
 * @returns {Promise<{ ack: boolean }>} - ack: true to ack message (success or duplicate)
 */
async function persistEvent(message) {
  const { tenant_id: tenantId, user_id: userId, event_id: eventId, event_type: eventType, timestamp, properties } = message
  const result = await eventRepository.insertEvent({
    tenantId,
    userId,
    eventId,
    eventType,
    timestamp: timestamp != null ? new Date(timestamp) : new Date(),
    properties: properties ?? {}
  })
  return { ack: true }
}

module.exports = { persistEvent }
