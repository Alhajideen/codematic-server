/**
 * Event contract for the data platform (see docs/DATA_PLATFORM_IMPLEMENTATION_GUIDE.md).
 * Canonical shape and validation rules — used by ingestion API and workers.
 */

// Required fields on every event payload
const REQUIRED_FIELDS = ['event_id', 'tenant_id', 'user_id', 'event_type', 'timestamp']

// Optional; flexible key-value for event-specific data
const OPTIONAL_FIELDS = ['properties']

// Common event types (extend as needed)
const EVENT_TYPES = [
  'page_view',
  'button_click',
  'purchase',
  'sign_up',
  'sign_in',
  'custom'
]

// Max JSON payload size (bytes) for ingestion
const MAX_PAYLOAD_BYTES = 64 * 1024 // 64 KB

// Idempotency: client can send event_id or use Idempotency-Key header
const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key'

module.exports = {
  REQUIRED_FIELDS,
  OPTIONAL_FIELDS,
  EVENT_TYPES,
  MAX_PAYLOAD_BYTES,
  IDEMPOTENCY_KEY_HEADER
}
