#!/usr/bin/env node
/**
 * Create Pub/Sub topic and push subscription for local emulator (IaC).
 * Run after the emulator is up; used by docker-compose pubsub-setup service.
 * Requires: PUBSUB_EMULATOR_HOST, GCP_PROJECT_ID (or PUBSUB_PROJECT_ID).
 */

const { PubSub } = require('@google-cloud/pubsub')

const projectId = process.env.GCP_PROJECT_ID || process.env.PUBSUB_PROJECT_ID || 'demo-project'
const topicName = process.env.PUBSUB_TOPIC_EVENTS || 'user-events'
const subscriptionName = process.env.PUBSUB_SUBSCRIPTION_EVENTS || 'user-events-push'
const pushEndpoint = process.env.PUBSUB_PUSH_ENDPOINT || 'http://persistence-worker:8080/'

const maxRetries = 10
const retryDelayMs = 2000

async function main() {
  if (!process.env.PUBSUB_EMULATOR_HOST) {
    console.error('PUBSUB_EMULATOR_HOST is required')
    process.exit(1)
  }

  const pubsub = new PubSub({ projectId })

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await pubsub.getTopics()
      break
    } catch (err) {
      if (attempt === maxRetries) {
        console.error('Emulator not ready after', maxRetries, 'attempts:', err.message)
        process.exit(1)
      }
      console.log(`Waiting for emulator (attempt ${attempt}/${maxRetries})...`)
      await new Promise((r) => setTimeout(r, retryDelayMs))
    }
  }

  try {
    let topic = pubsub.topic(topicName)
    const [topicExists] = await topic.exists()
    if (!topicExists) {
      await pubsub.createTopic(topicName)
      console.log(`Created topic: ${topicName}`)
    } else {
      console.log(`Topic already exists: ${topicName}`)
    }

    topic = pubsub.topic(topicName)
    let sub = topic.subscription(subscriptionName)
    const [subExists] = await sub.exists()
    if (!subExists) {
      await topic.createSubscription(subscriptionName, {
        pushConfig: { pushEndpoint }
      })
      console.log(`Created push subscription: ${subscriptionName} -> ${pushEndpoint}`)
    } else {
      console.log(`Subscription already exists: ${subscriptionName}`)
    }

    console.log('Pub/Sub resources ready.')
  } catch (err) {
    console.error('Failed to create Pub/Sub resources:', err.message)
    process.exit(1)
  }
}

main()
