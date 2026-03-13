/**
 * Context worker config (doc §6). GCP, Vertex AI, optional Cloud Tasks.
 */

const gcpConfig = require('../../config/gcp')

module.exports = {
  ...gcpConfig
}
