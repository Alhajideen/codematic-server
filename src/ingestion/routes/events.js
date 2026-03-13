/**
 * Event ingestion routes (doc §4). POST / accepts JSON events; validates tenant + body;
 * idempotency check; publish to Pub/Sub; return 202 with event_id.
 */

const express = require('express')
const router = express.Router()
const { tenantResolution } = require('../middlewares/tenantResolution')
const { validateEventBody } = require('../middlewares/validateEventBody')
const { getIdempotencyKey } = require('../../shared/idempotency')
const idempotencyStore = require('../services/idempotencyStore')
const { publishEvent } = require('../services/pubsub')

/**
 * POST / — Ingest one event. Body: event_id, tenant_id, user_id, event_type, timestamp, properties?.
 * Returns 202 + { event_id [, message_id ] } or 200 if duplicate (idempotent).
 */
router.post('/', tenantResolution, validateEventBody, async (req, res) => {
  const tenantId = req.tenantId
  const event = req.body
  const idempotencyKey = getIdempotencyKey(req)

  if (!idempotencyKey) {
    return res.status(400).json({
      success: false,
      message: 'event_id or Idempotency-Key header is required'
    })
  }

  const existing = await idempotencyStore.get(tenantId, idempotencyKey)
  if (existing.found) {
    return res.status(200).json(existing.response)
  }

  try {
    const { messageId } = await publishEvent(event)
    const response = { event_id: event.event_id }
    if (messageId) response.message_id = messageId
    await idempotencyStore.set(tenantId, idempotencyKey, response)
    res.status(202).json(response)
  // eslint-disable-next-line no-unused-vars
  } catch (err) {
    // Do not mark idempotency as consumed so client can retry (doc §4.2)
    res.status(503).json({
      success: false,
      message: 'Event ingestion temporarily unavailable'
    })
  }
})

module.exports = router
