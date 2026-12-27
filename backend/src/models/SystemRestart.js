const mongoose = require("mongoose");

const systemRestartSchema = new mongoose.Schema(
  {
    metricType: { type: String, enum: ["system", "process"], default: "system" },
    cpuUsage: { type: Number, required: true },
    processCpuUsage: { type: Number, default: 0 },
    threshold: { type: Number, required: true },
    status: {
      type: String,
      enum: ["triggered", "simulated_not_pm2_managed", "cooldown_skipped", "error"],
      required: true,
    },
    pm2Managed: { type: Boolean, default: false },
    pmId: { type: String, default: null },
    pid: { type: Number, default: null },
    reason: { type: String, default: null },
    triggeredAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true, collection: "system_restarts" }
);

module.exports = mongoose.model("SystemRestart", systemRestartSchema);
