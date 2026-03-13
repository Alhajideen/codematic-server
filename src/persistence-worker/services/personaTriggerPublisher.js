/**
 * Publish persona trigger messages after persistence (doc §6.2 Option A/B).
 * Message: { tenant_id, user_id } to persona-triggers topic.
 */

const { PubSub } = require('@google-cloud/pubsub')
const gcpConfig = require('../../config/gcp')

let pubsubClient = null
let topicInstance = null

function getClient() {
  if (!gcpConfig.projectId) return null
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
    topicInstance = client.topic(gcpConfig.personaTriggerTopicName)
  }
  return topicInstance
}

/**
 * Publish a persona trigger for (tenant_id, user_id).
 * @param {string} tenantId
 * @param {string} userId
 * @returns {Promise<void>}
 */
async function publishPersonaTrigger(tenantId, userId) {
  if (!tenantId || !userId) return

  const topic = getTopic()
  if (!topic) return

  const payload = {
    tenant_id: String(tenantId),
    user_id: String(userId)
  }

  const data = Buffer.from(JSON.stringify(payload), 'utf8')

  await topic.publishMessage({
    data
  })
}

module.exports = { publishPersonaTrigger }

