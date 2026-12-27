const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "AuthUser", default: null },
    actorEmail: { type: String, default: "system", index: true },
    actorRole: { type: String, default: "System" },
    action: { type: String, required: true, index: true },
    resource: { type: String, default: null },
    resourceId: { type: String, default: null },
    outcome: { type: String, enum: ["success", "failure"], default: "success", index: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "audit_logs" }
);

auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
