const config = require("./config");
const { sequelize } = require("../database/models").default;
const { QueryTypes } = require("sequelize");

// Import middlewares
const {
  validateApiVersion,
  addVersionHeaders,
} = require("../middlewares/apiVersion");
const notFound = require("../middlewares/notFound");
const errorHandler = require("../middlewares/errorHandler");

// Import API utilities
const { getApiPrefix } = require("../utils/apiVersion");

// Import data platform modules (doc §3)
const { eventsRouter } = require("../ingestion");

/**
 * Configure API versioning middleware
 * @param {Express} app - Express application instance
 */
const setupVersioningMiddleware = (app) => {
  // API versioning middleware
  app.use(validateApiVersion(["v1"])); // Add more versions as needed
  app.use(addVersionHeaders());
};

/**
 * Configure health and utility endpoints
 * @param {Express} app - Express application instance
 */
const setupUtilityRoutes = (app) => {
  const prefix = getApiPrefix();

  // Health check endpoint (always at root, no prefix)
  app.get("/health", (req, res) => {
    res.status(200).json({
      status: "OK",
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
      apiVersion: req.apiVersion || config.api.version,
      supportedVersions: getSupportedVersions(),
      apiPrefix: prefix || "none",
    });
  });

  // API version info endpoint (always at root, no prefix)
  app.get("/version", (req, res) => {
    res.status(200).json({
      currentVersion: config.api.version,
      requestedVersion: req.apiVersion,
      supportedVersions: getSupportedVersions(),
      apiPrefix: prefix || "none",
      timestamp: new Date().toISOString(),
    });
  });
};

/**
 * Configure versioned API routes.
 * Ingestion API: events (doc §1, §3, §4).
 */
const setupVersionedRoutes = (app) => {
  const apiVersion = config.api.version;
  const prefix = getApiPrefix();
  app.use(`${prefix}/${apiVersion}/events`, eventsRouter);
};

/**
 * Configure backward compatibility routes (without version).
 *
 * For this platform starter, we do not expose any legacy or
 * duplicate routes, so this is intentionally a no-op.
 *
 * @param {Express} app - Express application instance
 */
const setupBackwardCompatibilityRoutes = (app) => {
  // No backward compatibility routes registered.
};

/**
 * Configure error handling middleware
 * @param {Express} app - Express application instance
 */
const setupErrorHandling = (app) => {
  // 404 handler
  app.use(notFound);

  // Error handling middleware (should be last)
  app.use(errorHandler);
};

/**
 * Configure development-only routes
 * @param {Express} app - Express application instance
 */
const setupDevelopmentRoutes = (app) => {
  if (config.nodeEnv === "development") {
    const prefix = getApiPrefix();

    // Development test endpoint (always at root)
    app.get("/dev/test", (req, res) => {
      res.json({
        message: "Development test endpoint - working!",
        environment: config.nodeEnv,
        apiPrefix: prefix || "none",
        apiVersion: config.api.version,
        timestamp: new Date().toISOString(),
        note: "This endpoint is always at root level",
      });
    });

    // Development info endpoint (respects prefix setting)
    let devInfoPath;
    if (prefix) {
      devInfoPath = `${prefix}/dev/info`;
    } else {
      devInfoPath = "/dev/info";
    }

    app.get(devInfoPath, (req, res) => {
      res.json({
        message: "Development info endpoint - working!",
        environment: config.nodeEnv,
        currentPrefix: prefix || "none",
        fullPath: devInfoPath,
        apiVersion: config.api.version,
        serverConfig: {
          prefixEnabled: config.api.prefixEnabled,
          nodeEnv: config.nodeEnv,
          port: process.env.PORT || 3000,
        },
        timestamp: new Date().toISOString(),
      });
    });

    // Real-time events stream for dashboard (Server-Sent Events, dev-only)
    const eventsStreamPath = "/dev/events-stream";

    /**
     * SSE endpoint streaming recent ingested events for a tenant.
     * Query param: tenant_id (required).
     */
    app.get(eventsStreamPath, async (req, res) => {
      const tenantId = req.query.tenant_id;

      if (!tenantId) {
        return res.status(400).json({
          success: false,
          message: "tenant_id query parameter is required for events stream",
        });
      }

      // Set up SSE headers
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      if (typeof res.flushHeaders === "function") {
        res.flushHeaders();
      }
      const flush = () => {
        if (typeof res.flush === "function") res.flush();
      };

      let closed = false;
      let lastId = null;

      // Helper to send events fetched from DB
      const sendEvents = async (initial = false) => {
        if (closed) return;

        try {
          let sql;
          const replacements = { tenantId, limit: 200 };

          if (lastId === null) {
            // Initial load: last N events for the tenant
            sql = `
              SELECT id, tenant_id, user_id, event_id, event_type, timestamp, properties
              FROM "user_events"
              WHERE tenant_id = :tenantId
              ORDER BY id DESC
              LIMIT :limit;
            `;
          } else {
            // Subsequent loads: only events with id > lastId
            sql = `
              SELECT id, tenant_id, user_id, event_id, event_type, timestamp, properties
              FROM "user_events"
              WHERE tenant_id = :tenantId AND id > :lastId
              ORDER BY id ASC
              LIMIT :limit;
            `;
            replacements.lastId = lastId;
          }

          const rows = await sequelize.query(sql, {
            replacements,
            type: QueryTypes.SELECT,
          });

          if (!Array.isArray(rows) || rows.length === 0) {
            return;
          }

          // For initial load, rows are newest-first (id DESC) – send oldest first for readability.
          const ordered = initial ? [...rows].reverse() : rows;

          for (const row of ordered) {
            if (closed) return;

            const payload = {
              event_id: row.event_id,
              tenant_id: row.tenant_id,
              user_id: row.user_id,
              event_type: row.event_type,
              timestamp: row.timestamp,
              properties: row.properties ?? {},
            };

            res.write(`data: ${JSON.stringify(payload)}\n\n`);
            if (typeof res.flush === "function") {
              res.flush();
            }
            if (lastId === null || Number(row.id) > Number(lastId)) {
              lastId = Number(row.id);
            }
          }
        } catch (err) {
          if (closed) return;
          // Surface error to client as SSE event and close.
          const errorPayload = {
            success: false,
            message: "Failed to load events for stream",
            detail:
              config.nodeEnv === "development"
                ? String(err.message ?? err)
                : undefined,
          };
          res.write(`event: error\n`);
          res.write(`data: ${JSON.stringify(errorPayload)}\n\n`);
          res.end();
        }
      };

      // Initial connect: comment line to open the stream + initial batch
      res.write(": connected to events stream\n\n");
      flush();
      void sendEvents(true);

      // Poll for new events every 2 seconds
      const pollInterval = setInterval(() => {
        void sendEvents(false);
      }, 2000);

      // Keep-alive ping every 20 seconds so proxies don’t close the connection
      const keepAliveInterval = setInterval(() => {
        if (closed) return;
        res.write(": keep-alive\n\n");
      }, 20000);

      req.on("close", () => {
        closed = true;
        clearInterval(pollInterval);
        clearInterval(keepAliveInterval);
      });
    });


    // GET /dev/persona — Fetch AI-generated persona for a user (tenant-scoped).
    // If no persona exists, trigger computation on demand (context worker logic) then return.
    const personaPath = "/dev/persona";
    app.get(personaPath, async (req, res) => {
      const tenantId = req.query.tenant_id || "demo-tenant";
      const userId = req.query.user_id;
      if (!userId || typeof userId !== "string" || !userId.trim()) {
        return res.status(400).json({
          success: false,
          message: "query parameter user_id is required",
        });
      }
      const uid = userId.trim();
      try {
        const { getPersona } = require("../context-worker/db/personaRepository");
        let persona = await getPersona(tenantId, uid);
        if (!persona) {
          const { handlePersonaTrigger } = require("../context-worker/handlers/personaTriggerHandler");
          const { success } = await handlePersonaTrigger({
            tenant_id: tenantId,
            user_id: uid,
          });
          if (success) {
            persona = await getPersona(tenantId, uid);
          }
        }
        if (!persona) {
          return res.status(404).json({
            success: false,
            message:
              "No persona found for this user. Ingest events first (e.g. POST /dev/seed-event), then try again.",
          });
        }
        return res.status(200).json({
          success: true,
          data: persona,
        });
      } catch (err) {
        return res.status(500).json({
          success: false,
          message: "Failed to fetch or generate persona",
          detail:
            config.nodeEnv === "development"
              ? String(err.message ?? err)
              : undefined,
        });
      }
    });

    // Simple dev-only endpoint to seed events directly into user_events
    const seedEventPath = "/dev/seed-event";

    /**
     * POST /dev/seed-event — Insert one event row for testing the dashboard.
     * Body: { tenant_id, user_id, event_id, event_type, timestamp, properties? }
     * If fields are missing, sensible defaults are applied.
     */
    app.post(seedEventPath, async (req, res) => {
      try {
        const now = new Date();
        const {
          tenant_id: tenantId = "demo-tenant",
          user_id: userId = "demo-user",
          event_id: eventId = `ev-${now.getTime()}`,
          event_type: eventType = "custom",
          timestamp = now.toISOString(),
          properties = {},
        } = req.body ?? {};

        const sql = `
          INSERT INTO "user_events" (
            "tenant_id",
            "user_id",
            "event_id",
            "event_type",
            "timestamp",
            "properties"
          )
          VALUES (
            :tenantId,
            :userId,
            :eventId,
            :eventType,
            :timestamp,
            :properties
          )
          RETURNING id, tenant_id, user_id, event_id, event_type, timestamp, properties;
        `;

        const [rows] = await sequelize.query(sql, {
          replacements: {
            tenantId,
            userId,
            eventId,
            eventType,
            timestamp,
            properties: JSON.stringify(properties ?? {}),
          },
          type: QueryTypes.INSERT,
        });

        const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

        return res.status(201).json({
          success: true,
          message: "Event seeded successfully",
          data:
            row ?? {
              tenant_id: tenantId,
              user_id: userId,
              event_id: eventId,
              event_type: eventType,
              timestamp,
              properties,
            },
        });
      } catch (err) {
        return res.status(500).json({
          success: false,
          message: "Failed to seed event",
          detail:
            config.nodeEnv === "development"
              ? String(err.message ?? err)
              : undefined,
        });
      }
    });
  }
};

/**
 * Setup all routes and middleware in the correct order
 * @param {Express} app - Express application instance
 */
const setupRoutes = (app) => {
  // 1. API versioning middleware (should be early, after body parsing)
  setupVersioningMiddleware(app);

  // 2. Utility endpoints (health, version info)
  setupUtilityRoutes(app);

  // 3. Development routes (only in development)
  setupDevelopmentRoutes(app);

  // 4. Versioned API routes (none yet – reserved for future modules)
  setupVersionedRoutes(app);

  // 5. Backward compatibility routes (disabled in this starter)
  setupBackwardCompatibilityRoutes(app);

  // 6. Error handling (should be last)
  setupErrorHandling(app);
};

/**
 * Get supported API versions
 * @returns {Array} Array of supported versions
 */
const getSupportedVersions = () => {
  return ["v1"]; // Update this when adding more versions, example: ['v1', 'v2']
};

/**
 * Add a new API version
 * @param {string} version - New version to add (e.g., 'v2')
 * @param {Object} routes - Routes object containing auth and user routes for the new version
 * @param {Express} app - Express application instance
 */
const addNewVersion = (version, routes, app) => {
  const prefix = getApiPrefix();

  // Add versioned routes for new version
  if (routes.auth) {
    app.use(`${prefix}/${version}/auth`, routes.auth);
  }
  if (routes.users) {
    app.use(`${prefix}/${version}/users`, routes.users);
  }
};

module.exports = {
  setupRoutes,
  setupVersioningMiddleware,
  setupUtilityRoutes,
  setupVersionedRoutes,
  setupBackwardCompatibilityRoutes,
  setupErrorHandling,
  setupDevelopmentRoutes,
  getSupportedVersions,
  addNewVersion,
};
