/**
 * Admin Audit Log service (`admin_audit_logs`).
 * Records immutable audit entries for UPDATE_DRAFT, PUBLISH, ROLLBACK, PRUNE_BLOBS, IMPORT_JSON.
 */

export const VALID_AUDIT_ACTIONS = new Set([
  'UPDATE_DRAFT',
  'PUBLISH',
  'ROLLBACK',
  'PRUNE_BLOBS',
  'IMPORT_JSON',
]);

const memoryAuditLogs = [];
let memoryAuditSeq = 1;

export async function recordAdminAuditLog(
  pool,
  { adminId, action, entityType, entityId = null, summary = '', metadata = {} }
) {
  const safeAction = VALID_AUDIT_ACTIONS.has(action) ? action : 'UPDATE_DRAFT';
  const safeAdmin = String(adminId || 'system').slice(0, 64);
  const safeEntityType = String(entityType || 'unknown').slice(0, 64);
  const safeEntityId = entityId === null || entityId === undefined ? null : String(entityId).slice(0, 128);
  const safeSummary = String(summary || '').slice(0, 500);
  const safeMeta = metadata && typeof metadata === 'object' ? metadata : {};

  if (!pool) {
    const entry = {
      id: memoryAuditSeq++,
      adminId: safeAdmin,
      action: safeAction,
      entityType: safeEntityType,
      entityId: safeEntityId,
      summary: safeSummary,
      metadata: safeMeta,
      createdAt: new Date().toISOString(),
    };
    memoryAuditLogs.unshift(entry);
    if (memoryAuditLogs.length > 500) memoryAuditLogs.length = 500;
    return entry;
  }

  try {
    const res = await pool.query(
      `INSERT INTO admin_audit_logs (admin_id, action, entity_type, entity_id, summary, metadata)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id, admin_id, action, entity_type, entity_id, summary, metadata, created_at`,
      [safeAdmin, safeAction, safeEntityType, safeEntityId, safeSummary, JSON.stringify(safeMeta)]
    );
    const r = res.rows[0];
    return {
      id: Number(r.id),
      adminId: r.admin_id,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      summary: r.summary,
      metadata: r.metadata || {},
      createdAt: r.created_at,
    };
  } catch (err) {
    console.warn('[Lumina Audit] Failed to record admin_audit_logs:', err.message);
    return null;
  }
}

export async function listAdminAuditLogs(pool, { limit = 50, offset = 0, action = '' } = {}) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const filterAction = VALID_AUDIT_ACTIONS.has(action) ? action : '';

  if (!pool) {
    const filtered = filterAction
      ? memoryAuditLogs.filter((r) => r.action === filterAction)
      : memoryAuditLogs;
    return filtered.slice(safeOffset, safeOffset + safeLimit);
  }

  const params = [];
  let where = '';
  if (filterAction) {
    params.push(filterAction);
    where = `WHERE action = $${params.length}`;
  }
  params.push(safeLimit, safeOffset);

  const res = await pool.query(
    `SELECT id, admin_id, action, entity_type, entity_id, summary, metadata, created_at
     FROM admin_audit_logs
     ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return res.rows.map((r) => ({
    id: Number(r.id),
    adminId: r.admin_id,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    summary: r.summary,
    metadata: r.metadata || {},
    createdAt: r.created_at,
  }));
}
