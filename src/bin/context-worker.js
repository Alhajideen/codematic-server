#!/usr/bin/env node
/**
 * Context worker entrypoint (doc §3, §6). Triggered by Pub/Sub push or Cloud Tasks.
 * Aggregates last 50 events per user, calls Vertex AI, stores persona JSON.
 */

const { handlePersonaTrigger } = require('../context-worker/handlers/personaTriggerHandler')

async function main() {
  console.log('Context worker entrypoint loaded. Use HTTP server for Pub/Sub push or Cloud Tasks.')
  if (require.main === module) {
    console.log('Run as HTTP server (POST / or /process) to receive triggers.')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

module.exports = { handlePersonaTrigger }
