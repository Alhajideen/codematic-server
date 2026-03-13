/**
 * Tenant resolution and validation (see docs/DATA_PLATFORM_IMPLEMENTATION_GUIDE.md §8).
 * Every request must carry tenant_id; all storage and queries are scoped by tenant.
 */

/**
 * Validates tenant_id format and (when implemented) checks against allowed tenants.
 * @param {string} tenantId - Raw tenant identifier from path, header, or JWT
 * @returns {{ valid: boolean, error?: string }}
 */
function validateTenantId(tenantId) {
  if (tenantId == null || String(tenantId).trim() === '') {
    return { valid: false, error: 'tenant_id is required' }
  }
  const id = String(tenantId).trim()
  // Basic format: non-empty, reasonable length; extend with allow-list or DB lookup
  if (id.length > 128) {
    return { valid: false, error: 'tenant_id too long' }
  }
  return { valid: true }
}

module.exports = {
  validateTenantId
}
