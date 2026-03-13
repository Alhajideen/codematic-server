require('dotenv').config()

// Server configuration
const port = process.env.PORT ?? 3000
const host = process.env.HOST ?? 'localhost'
const nodeEnv = process.env.NODE_ENV ?? 'development'

// API configuration
const api = {
  version: process.env.API_VERSION ?? 'v1',
  prefixEnabled: process.env.API_PREFIX_ENABLED === 'true'
}

// Rate limiting configuration
const rateLimit = {
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? '900000'), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS ?? '100')
}

// Frontend URL
const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000'

// JWT (auth middleware, tokenGenerator)
const jwt = {
  secret: process.env.JWT_SECRET ?? 'change-me-in-production',
  expiresIn: process.env.JWT_EXPIRES_IN ?? '7d'
}

module.exports = {
  port,
  host,
  nodeEnv,
  api,
  rateLimit,
  frontendUrl,
  jwt
}