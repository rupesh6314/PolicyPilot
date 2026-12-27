const mongoose = require("mongoose");
const SystemRestart = require("../models/SystemRestart");
const { cpuMonitorService } = require("../services/cpuMonitorService");
const { sseHub, setupSseResponse, sendSseEvent } = require("../services/sseService");
const env = require("../config/env");

async function getHealth(_req, res) {
  const dbReady = mongoose.connection.readyState === 1;
  const metrics = cpuMonitorService.getMetrics();
  const status = dbReady ? "healthy" : "degraded";

  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: {
      connected: dbReady,
      name: mongoose.connection.name || null,
    },
    cpuMonitor: {
      enabled: env.cpuMonitor.enabled,
      mode: metrics.metricMode,
      threshold: metrics.threshold,
      pm2Managed: metrics.pm2Managed,
    },
    scheduler: {
      enabled: env.scheduler.enabled,
      defaultTimezone: env.scheduler.defaultTimezone,
    },
  });
}

async function getMetrics(_req, res, next) {
  try {
    const metrics = cpuMonitorService.getMetrics();
    const lastRestart = await SystemRestart.findOne({ status: { $in: ["triggered", "simulated_not_pm2_managed"] } })
      .sort({ triggeredAt: -1 })
      .lean();

    res.json({
      success: true,
      ...metrics,
      lastRecordedRestart: lastRestart || null,
    });
  } catch (err) {
    next(err);
  }
}

async function streamMetrics(req, res) {
  setupSseResponse(res);
  sendSseEvent(res, "metric", cpuMonitorService.getMetrics());

  const onMetric = (sample) => {
    sendSseEvent(res, "metric", sample);
  };
  const onRestart = (event) => {
    sendSseEvent(res, "restart", event);
  };
  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 15000);

  sseHub.on("cpu:metric", onMetric);
  sseHub.on("cpu:restart", onRestart);

  req.on("close", () => {
    clearInterval(heartbeat);
    sseHub.off("cpu:metric", onMetric);
    sseHub.off("cpu:restart", onRestart);
  });
}

async function getRestarts(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

    const [items, total] = await Promise.all([
      SystemRestart.find()
        .sort({ triggeredAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SystemRestart.countDocuments(),
    ]);

    res.json({
      success: true,
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getHealth, getMetrics, streamMetrics, getRestarts };
