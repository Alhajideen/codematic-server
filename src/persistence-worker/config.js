/**
 * Persistence worker config (doc §5). Loads GCP and DB config.
 */

const gcpConfig = require('../../config/gcp')

module.exports = {
  ...gcpConfig,
  // Subscription ID for push (when deployed to Cloud Run)
  subscriptionName: process.env.PUBSUB_SUBSCRIPTION_EVENTS ?? 'user-events-sub'
}
