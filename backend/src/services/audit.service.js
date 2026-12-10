import { prisma } from '../config/prisma.js';

/**
 * Records an immutable audit trail entry for officer and agent actions.
 */
export async function logAudit({ officerId = null, action, entityType, entityId = null, details = null }) {
  try {
    return await prisma.auditLog.create({
      data: {
        officerId,
        action,
        entityType,
        entityId: entityId !== null && entityId !== undefined ? String(entityId) : null,
        details: details ? JSON.stringify(details) : null,
      },
    });
  } catch (err) {
    console.error('Failed to write audit log:', err.message);
    return null;
  }
}
