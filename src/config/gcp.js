/**
 * GCP services configuration (see docs/DATA_PLATFORM_IMPLEMENTATION_GUIDE.md §2).
 * All values from env; used by ingestion API, persistence worker, and context worker.
 */

require('dotenv').config()

// Project and region
const projectId = process.env.GCP_PROJECT_ID ?? ''
const region = process.env.GCP_REGION ?? 'us-central1'

// Pub/Sub — event ingestion topic; optional dead-letter
const pubsub = {
  topicName: process.env.PUBSUB_TOPIC_EVENTS ?? 'user-events',
  deadLetterTopicName: process.env.PUBSUB_DEAD_LETTER_TOPIC ?? ''
}

// Optional: persona trigger topic (when context worker is driven by second subscription)
const personaTriggerTopicName = process.env.PUBSUB_TOPIC_PERSONA_TRIGGERS ?? 'persona-triggers'

// Cloud SQL / Firestore — persistence worker
const database = {
  // Use existing DB_* from config/database.js for Cloud SQL
  useFirestore: process.env.DATA_STORE === 'firestore'
}

// Vertex AI — context worker (Gemini)
const vertexAi = {
  model: process.env.VERTEX_AI_MODEL ?? 'gemini-1.5-pro',
  location: process.env.VERTEX_AI_LOCATION ?? region
}

// Cloud Tasks — optional queue for persona computation
const cloudTasks = {
  queueName: process.env.CLOUD_TASKS_QUEUE_PERSONA ?? 'persona-queue',
  location: process.env.CLOUD_TASKS_LOCATION ?? region
}

module.exports = {
  projectId,
  region,
  pubsub,
  personaTriggerTopicName,
  database,
  vertexAi,
  cloudTasks
}
