#!/usr/bin/env node
/**
 * Persistence worker entrypoint (doc §3, §5).
 * Consumes from Pub/Sub (push to this service or pull); inserts into Cloud SQL/Firestore.
 * Run as separate process or Cloud Run service.
 */

const { handleEventMessage } = require('../persistence-worker/handlers/eventMessageHandler')

// Stub: when using Pub/Sub push, the worker is an HTTP server that receives POST with message.
// When using pull, a long-running loop subscribes and calls handleEventMessage per message.
async function main() {
  console.log('Persistence worker entrypoint loaded. Use HTTP server for push or subscribe for pull.')
  // Export for use by HTTP server (e.g. in same repo or Cloud Run):
  // POST / -> parse Pub/Sub push envelope -> handleEventMessage(message) -> 200/500
  if (require.main === module) {
    console.log('Run as HTTP server for Pub/Sub push, or require and start pull subscriber.')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

module.exports = { handleEventMessage }
