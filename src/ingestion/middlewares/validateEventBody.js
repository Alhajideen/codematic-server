/**
 * Validates request body against shared event schema (doc §4.2 Step 1.1).
 * Rejects invalid payloads with 400.
 */

const {
  REQUIRED_FIELDS,
  EVENT_TYPES,
  MAX_PAYLOAD_BYTES
} = require('../../shared/event-schema')

function validateEventBody(req, res, next) {
  const body = req.body
  if (!body || typeof body !== 'object') {
    return res.status(400).json({
      success: false,
      message: 'Request body must be a JSON object'
    })
  }

  for (const field of REQUIRED_FIELDS) {
    if (body[field] == null || String(body[field]).trim() === '') {
      return res.status(400).json({
        success: false,
        message: `Missing or empty required field: ${field}`
      })
    }
  }

  if (!EVENT_TYPES.includes(body.event_type)) {
    return res.status(400).json({
      success: false,
      message: `event_type must be one of: ${EVENT_TYPES.join(', ')}`
    })
  }

  const ts = body.timestamp
  const parsed = typeof ts === 'number' ? ts : Date.parse(ts)
  if (Number.isNaN(parsed)) {
    return res.status(400).json({
      success: false,
      message: 'timestamp must be a valid date or number'
    })
  }

  // Optional payload size check (approximate)
  try {
    const size = Buffer.byteLength(JSON.stringify(body), 'utf8')
    if (size > MAX_PAYLOAD_BYTES) {
      return res.status(400).json({
        success: false,
        message: `Payload exceeds max size (${MAX_PAYLOAD_BYTES} bytes)`
      })
    }
  } catch {
    return res.status(400).json({
      success: false,
      message: 'Invalid payload'
    })
  }

  next()
}

module.exports = { validateEventBody }
