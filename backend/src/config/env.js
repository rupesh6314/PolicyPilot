const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function toInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toFloat(value, fallback) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBool(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return ["true", "1", "yes"].includes(String(value).toLowerCase());
}

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: toInt(process.env.PORT, 5000),
  mongodbUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/policypilot",
  jwtSecret: process.env.JWT_SECRET || "dev-only-fallback-secret-change-in-env",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  sseTokenExpiresIn: process.env.SSE_TOKEN_EXPIRES_IN || "120s",
  corsOrigin: (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  uploadMaxMb: toInt(process.env.UPLOAD_MAX_MB, 25),
  importBatchSize: toInt(process.env.IMPORT_BATCH_SIZE, 250),
  cpuMonitor: {
    enabled: toBool(process.env.CPU_MONITOR_ENABLED, true),
    mode: process.env.CPU_MONITOR_MODE === "process" ? "process" : "system",
    thresholdPercent: toFloat(process.env.CPU_THRESHOLD_PERCENT, 70),
    checkIntervalMs: toInt(process.env.CPU_CHECK_INTERVAL_MS, 5000),
    cooldownMs: toInt(process.env.CPU_RESTART_COOLDOWN_MS, 60000),
    consecutiveBreaches: Math.max(1, toInt(process.env.CPU_CONSECUTIVE_BREACHES, 1)),
    autoRestart: toBool(process.env.CPU_AUTO_RESTART, true),
    historyLimit: toInt(process.env.CPU_HISTORY_LIMIT, 120),
  },
  scheduler: {
    enabled: toBool(process.env.SCHEDULER_ENABLED, true),
    pollIntervalMs: toInt(process.env.SCHEDULER_POLL_INTERVAL_MS, 5000),
    defaultTimezone: process.env.DEFAULT_TIMEZONE || "Asia/Kolkata",
    staleLockMs: toInt(process.env.SCHEDULER_STALE_LOCK_MS, 120000),
  },
  rateLimit: {
    windowMs: toInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: toInt(process.env.RATE_LIMIT_MAX, 600),
  },
  seed: {
    adminName: process.env.SEED_ADMIN_NAME || "System Administrator",
    adminEmail: process.env.SEED_ADMIN_EMAIL || "admin@policypilot.local",
    adminPassword: process.env.SEED_ADMIN_PASSWORD || "",
    operatorName: process.env.SEED_OPERATOR_NAME || "Operations Analyst",
    operatorEmail: process.env.SEED_OPERATOR_EMAIL || "operator@policypilot.local",
    operatorPassword: process.env.SEED_OPERATOR_PASSWORD || "",
  },
};

module.exports = env;
