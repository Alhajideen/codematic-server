/**
 * Resolves and validates tenant_id for event ingestion (doc §8.1).
 * Attach tenant_id from path, header (X-Tenant-ID), or body; reject if missing/invalid.
 */

const { tenant } = require('../../shared')

function tenantResolution(req, res, next) {
  const fromPath = req.params?.tenantId
  const fromHeader = req.get('X-Tenant-ID')
  const fromBody = req.body?.tenant_id

  const tenantId = fromPath ?? fromHeader ?? fromBody
  const result = tenant.validateTenantId(tenantId)

  if (!result.valid) {
    return res.status(403).json({
      success: false,
      message: result.error ?? 'Invalid tenant'
    })
  }
  req.tenantId = String(tenantId).trim()
  next()
}

module.exports = { tenantResolution }
