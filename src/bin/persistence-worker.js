#!/usr/bin/env node
/**
 * Persistence worker entrypoint (doc §3, §5).
 * Consumes from Pub/Sub (push to this service or pull); inserts into Cloud SQL/Firestore.
 * Run as separate process or Cloud Run service.
 */

const express = require('express')
const http = require('http')
const { sequelize } = require('../database/models').default
const { handleEventMessage } = require('../persistence-worker/handlers/eventMessageHandler')

async function main() {
  const app = express()
  app.use(express.json())

  /**
   * Pub/Sub push endpoint for Cloud Run.
   * Expects the standard Pub/Sub push envelope: { message: { data, attributes }, subscription }.
   */
  app.post('/', async (req, res) => {
    const envelope = req.body
    if (!envelope || !envelope.message) {
      return res.status(400).send('Bad Request: no Pub/Sub message in request body.')
    }

    try {
      const { ack } = await handleEventMessage(envelope.message)
      if (ack) {
        return res.status(200).send('OK')
      }
      return res.status(500).send('NACK')
    } catch (err) {
      console.error('Error handling persistence Pub/Sub message:', err)
      // 500 so Pub/Sub will retry.
      return res.status(500).send('Internal Server Error')
    }
  })

  const port = process.env.PORT || 8080
  const server = http.createServer(app)

  try {
    // Ensure DB is reachable before accepting traffic.
    await sequelize.authenticate()
    console.log('✅ Persistence worker DB connection established.')
  } catch (err) {
    console.error('❌ Persistence worker failed to connect to DB:', err)
    process.exit(1)
  }

  server.listen(port, () => {
    console.log(`🚀 Persistence worker listening on port ${port}`)
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

module.exports = { handleEventMessage }
