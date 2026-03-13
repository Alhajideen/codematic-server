# Codematic Server (Take-Home Review Guide)

This service is the backend for the Codematic take-home. It ingests user events, persists them, streams recent events to the dashboard, and computes AI personas from user activity.

This README is written for interview review so a reviewer can quickly clone, run, and validate the core behavior.

## What This Backend Covers

- Event ingestion API
- Postgres persistence for ingested events
- Real-time event stream endpoint for the dashboard (SSE)
- Persona generation and retrieval endpoints
- Local developer endpoints for quick demo/testing

## Project Structure in This Take-Home

The repository contains two applications:

- `codematic-server` (this folder): Node.js + Express backend
- `codematic-dashboard`: Next.js frontend

## Clone the Project

```bash
git clone <your-repo-url>
cd codematic-takehome
```

## Backend Setup

From the repository root:

```bash
cd codematic-server
npm install
cp .env.example .env
```

### Important environment defaults

- API port: `3001`
- Postgres host/port: `localhost:5433`
- CORS frontend URL: `http://localhost:3000`

You can keep these defaults for local review.

## Run the Backend

Two practical ways to run it:

### Option A: Full local stack with Docker (recommended)

Starts app + Postgres + Pub/Sub emulator + worker services:

```bash
docker compose up --build
```

Backend URL: `http://localhost:3001`

### Option B: API-only local development

If you already have Postgres running and configured in `.env`:

```bash
npm run dev
```

## Reviewer Quick Validation Flow

After the backend is running:

### 1) Health check

```bash
curl http://localhost:3001/health
```

### 2) Seed a demo event

Use the dev helper endpoint to create an event quickly:

```bash
curl -X POST http://localhost:3001/dev/seed-event \
  -H "Content-Type: application/json" \
  -d '{
    "tenant_id": "demo-tenant",
    "user_id": "demo-user",
    "event_type": "page_view",
    "properties": { "page": "/pricing" }
  }'
```

### 3) Validate live stream endpoint

```bash
curl -N "http://localhost:3001/dev/events-stream?tenant_id=demo-tenant"
```

You should see streamed events data in SSE format.

### 4) Validate persona endpoint

```bash
curl "http://localhost:3001/dev/persona?tenant_id=demo-tenant&user_id=demo-user"
```

If a persona is available/generated, the endpoint returns persona data and metadata.

## Main Endpoints

- `GET /health`
- `GET /version`
- `POST /v1/events`
- `GET /dev/events-stream?tenant_id=<tenant_id>`
- `GET /dev/persona?tenant_id=<tenant_id>&user_id=<user_id>`
- `POST /dev/seed-event`

## Test Commands

```bash
npm run test:setup
npm test
```

## Interview Review Notes

- Architecture and trade-offs are documented in:
  - `docs/SYSTEM_DESIGN.md`
  - `docs/AI_JOURNEY.md`
- The backend intentionally includes development-focused endpoints to make behavior easy to validate without extra tooling.

