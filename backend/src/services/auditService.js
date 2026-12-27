const AuditLog = require("../models/AuditLog");
const logger = require("../utils/logger");

const SENSITIVE_KEYS = new Set(["password", "passwordHash", "token", "jwt", "authorization", "secret"]);

function sanitizeMetadata(obj) {
  if (!obj || typeof obj !== "object") return {};
  const clean = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
    clean[key] = value;
  }
  return clean;
}

async function logAudit({ req = null, actor = null, action, resource = null, resourceId = null, outcome = "success", metadata = {} }) {
  try {
    const resolvedActor = actor || (req && req.user) || null;
    await AuditLog.create({
      actorId: resolvedActor ? resolvedActor._id : null,
      actorEmail: resolvedActor ? resolvedActor.email : "system",
      actorRole: resolvedActor ? resolvedActor.role : "System",
      action,
      resource,
      resourceId: resourceId ? String(resourceId) : null,
      outcome,
      metadata: sanitizeMetadata(metadata),
      ipAddress: req ? req.ip || req.socket?.remoteAddress || null : null,
    });
  } catch (err) {
    logger.warn("Failed to write audit log", { action, error: err.message });
  }
}

module.exports = { logAudit };
