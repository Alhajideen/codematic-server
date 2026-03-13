/**
 * Pub/Sub publish for event ingestion (doc §4.2 Step 1.3).
 * Publish event to user-events topic; message attributes: tenant_id, event_id, user_id.
 * Uses @google-cloud/pubsub. Set PUBSUB_EMULATOR_HOST for local testing.
 */

const { PubSub } = require('@google-cloud/pubsub')
const gcpConfig = require('../../config/gcp')

let pubsubClient = null
let topicInstance = null

function getClient() {
  if (!gcpConfig.projectId) {
    return null
  }
  if (!pubsubClient) {
    const options = {}
    if (process.env.PUBSUB_EMULATOR_HOST) {
      options.apiEndpoint = process.env.PUBSUB_EMULATOR_HOST
    }
    pubsubClient = new PubSub({ projectId: gcpConfig.projectId, ...options })
  }
  return pubsubClient
}

function getTopic() {
  const client = getClient()
  if (!client) return null
  if (!topicInstance) {
    topicInstance = client.topic(gcpConfig.pubsub.topicName)
  }
  return topicInstance
}

/**
 * Publish event payload to the configured topic.
 * @param {object} event - Validated event { event_id, tenant_id, user_id, event_type, timestamp, properties? }
 * @returns {Promise<{ messageId?: string }>}
 */
async function publishEvent(event) {
  const topic = getTopic()
  if (!topic) {
    return { messageId: undefined }
  }

  /* eslint-disable camelcase -- Pub/Sub attributes match event payload (doc §4.2) */
  const attributes = {
    tenant_id: String(event.tenant_id),
    event_id: String(event.event_id),
    user_id: String(event.user_id)
  }
  /* eslint-enable camelcase */

  const data = Buffer.from(JSON.stringify(event), 'utf8')

  const messageId = await topic.publishMessage({
    data,
    attributes
  })

  return { messageId }
}

module.exports = { publishEvent, getClient, getTopic }
