#!/usr/bin/env node
/**
 * Context worker entrypoint (doc §3, §6). Triggered by Pub/Sub push or Cloud Tasks.
 * Aggregates last 50 events per user, calls Vertex AI, stores persona JSON.
 */

const express = require('express')
const http = require('http')
const { handlePersonaTrigger } = require('../context-worker/handlers/personaTriggerHandler')

async function main() {
  const app = express()
  app.use(express.json())

  /**
   * Root endpoint for Pub/Sub push or generic trigger.
   * - If body has { message: { data } }, treat as Pub/Sub envelope and decode JSON payload.
   * - Otherwise, treat body itself as the trigger payload.
   */
  app.post('/', async (req, res) => {
    let payload

    try {
      if (req.body && req.body.message && req.body.message.data) {
        const raw = req.body.message.data
        const decoded = Buffer.from(raw, 'base64').toString('utf8')
        payload = JSON.parse(decoded)
      } else {
        payload = req.body
      }
    } catch (err) {
      console.error('Failed to parse context worker payload:', err)
      return res.status(400).send('Bad Request: invalid payload.')
    }

    try {
      const { success } = await handlePersonaTrigger(payload)
      if (!success) {
        return res.status(400).send('Bad Request: missing tenant_id or user_id.')
      }
      return res.status(200).send('OK')
    } catch (err) {
      console.error('Error handling persona trigger:', err)
      // 500 so Pub/Sub / Cloud Tasks can retry.
      return res.status(500).send('Internal Server Error')
    }
  })

  const port = process.env.PORT || 8080
  const server = http.createServer(app)

  server.listen(port, () => {
    console.log(`🚀 Context worker listening on port ${port}`)
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

module.exports = { handlePersonaTrigger }
