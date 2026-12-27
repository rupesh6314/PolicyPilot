const os = require("os");
const env = require("../config/env");
const SystemRestart = require("../models/SystemRestart");
const { sseHub } = require("./sseService");
const { logAudit } = require("./auditService");
const logger = require("../utils/logger");

function snapshotSystemCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total, cores: cpus.length || 1 };
}

class CpuMonitorService {
  constructor(options = {}) {
    this.mode = options.mode || env.cpuMonitor.mode;
    this.threshold = options.threshold ?? env.cpuMonitor.thresholdPercent;
    this.checkIntervalMs = options.checkIntervalMs ?? env.cpuMonitor.checkIntervalMs;
    this.cooldownMs = options.cooldownMs ?? env.cpuMonitor.cooldownMs;
    this.consecutiveBreachesRequired = options.consecutiveBreaches ?? env.cpuMonitor.consecutiveBreaches;
    this.autoRestart = options.autoRestart ?? env.cpuMonitor.autoRestart;
    this.historyLimit = options.historyLimit ?? env.cpuMonitor.historyLimit;
    this.restartHandler = options.restartHandler || null;

    this.timer = null;
    this.history = [];
    this.lastRestartAt = null;
    this.lastCheckedAt = null;
    this.consecutiveBreaches = 0;
    this.serverStatus = "running";
    this.prevSystem = snapshotSystemCpuTimes();
    this.prevProcess = process.cpuUsage();
    this.prevHrTime = process.hrtime.bigint();
    this.latestSample = null;
  }

  sample() {
    const nowSys = snapshotSystemCpuTimes();
    const idleDelta = nowSys.idle - this.prevSystem.idle;
    const totalDelta = nowSys.total - this.prevSystem.total;
    const systemCpuUsage = totalDelta > 0 ? Math.max(0, Math.min(100, ((totalDelta - idleDelta) / totalDelta) * 100)) : 0;

    const nowProc = process.cpuUsage();
    const nowHr = process.hrtime.bigint();
    const elapsedMicros = Number(nowHr - this.prevHrTime) / 1000;
    const procDeltaMicros = (nowProc.user - this.prevProcess.user) + (nowProc.system - this.prevProcess.system);
    const processCpuSingleCore = elapsedMicros > 0 ? (procDeltaMicros / elapsedMicros) * 100 : 0;
    const processCpuNormalized = Math.max(0, Math.min(100, processCpuSingleCore / nowSys.cores));

    this.prevSystem = nowSys;
    this.prevProcess = nowProc;
    this.prevHrTime = nowHr;

    const activeMetric = this.mode === "process" ? processCpuNormalized : systemCpuUsage;
    const roundedCpu = Number(activeMetric.toFixed(2));
    const roundedSystem = Number(systemCpuUsage.toFixed(2));
    const roundedProcess = Number(processCpuNormalized.toFixed(2));

    const mem = process.memoryUsage();
    const nowIso = new Date().toISOString();
    this.lastCheckedAt = nowIso;

    const sample = {
      cpuUsage: roundedCpu,
      systemCpuUsage: roundedSystem,
      processCpuUsage: roundedProcess,
      processCpuSingleCore: Number(processCpuSingleCore.toFixed(2)),
      metricMode: this.mode,
      threshold: this.threshold,
      cores: nowSys.cores,
      memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      uptimeSeconds: Math.round(process.uptime()),
      serverStatus: this.serverStatus,
      pm2Managed: this.isPm2Managed(),
      lastCheckedAt: nowIso,
      warning: roundedCpu >= this.threshold * 0.85 && roundedCpu < this.threshold,
      breached: roundedCpu >= this.threshold,
    };

    this.latestSample = sample;
    this.history.push(sample);
    if (this.history.length > this.historyLimit) {
      this.history.shift();
    }

    return sample;
  }

  isPm2Managed() {
    return process.env.pm_id !== undefined || process.env.PM_ID !== undefined;
  }

  getPmId() {
    return process.env.pm_id ?? process.env.PM_ID ?? null;
  }

  async evaluateSample(sample) {
    sseHub.emitCpuMetric(sample);

    if (sample.cpuUsage < this.threshold) {
      this.consecutiveBreaches = 0;
      if (this.serverStatus === "restarting") return { action: "none" };
      this.serverStatus = sample.warning ? "warning" : "running";
      return { action: "none" };
    }

    this.consecutiveBreaches += 1;
    if (this.consecutiveBreaches < this.consecutiveBreachesRequired) {
      this.serverStatus = "warning";
      return { action: "pending_breaches", consecutiveBreaches: this.consecutiveBreaches };
    }

    const nowMs = Date.now();
    if (this.lastRestartAt && nowMs - this.lastRestartAt < this.cooldownMs) {
      const remainingMs = this.cooldownMs - (nowMs - this.lastRestartAt);
      logger.warn("CPU threshold breached during cooldown period", {
        cpuUsage: sample.cpuUsage,
        threshold: this.threshold,
        remainingMs,
      });
      await this.recordRestartEvent({
        sample,
        status: "cooldown_skipped",
        reason: `Cooldown active (${Math.ceil(remainingMs / 1000)}s remaining)`,
      });
      return { action: "cooldown_skipped", remainingMs };
    }

    this.lastRestartAt = nowMs;
    this.consecutiveBreaches = 0;

    if (!this.autoRestart) {
      await this.recordRestartEvent({
        sample,
        status: "simulated_not_pm2_managed",
        reason: "Auto-restart disabled via CPU_AUTO_RESTART=false",
      });
      return { action: "auto_restart_disabled" };
    }

    if (this.restartHandler) {
      this.serverStatus = "restarting";
      const event = await this.recordRestartEvent({
        sample,
        status: "triggered",
        reason: `CPU ${sample.cpuUsage}% reached threshold ${this.threshold}% (custom restart handler)`,
      });
      await this.restartHandler(sample, event);
      return { action: "triggered_custom", event };
    }

    if (this.isPm2Managed()) {
      this.serverStatus = "restarting";
      const event = await this.recordRestartEvent({
        sample,
        status: "triggered",
        reason: `CPU ${sample.cpuUsage}% reached threshold ${this.threshold}%; exiting for PM2 controlled restart`,
      });
      logger.warn("Triggering PM2 controlled restart due to CPU threshold", {
        cpuUsage: sample.cpuUsage,
        threshold: this.threshold,
        pmId: this.getPmId(),
      });
      setTimeout(() => process.exit(1), 250);
      return { action: "triggered_pm2", event };
    }

    // Never falsely claim a server restart occurred when not managed by PM2
    const event = await this.recordRestartEvent({
      sample,
      status: "simulated_not_pm2_managed",
      reason: `CPU ${sample.cpuUsage}% reached threshold ${this.threshold}%, but process is not running under PM2. Run via "npm run start:pm2" to enable live restarts.`,
    });
    logger.warn("CPU threshold reached without PM2 process manager — restart logged but not executed", {
      cpuUsage: sample.cpuUsage,
      threshold: this.threshold,
    });
    return { action: "not_pm2_managed", event };
  }

  async recordRestartEvent({ sample, status, reason }) {
    try {
      const event = await SystemRestart.create({
        metricType: this.mode,
        cpuUsage: sample.cpuUsage,
        processCpuUsage: sample.processCpuUsage,
        threshold: this.threshold,
        status,
        pm2Managed: this.isPm2Managed(),
        pmId: this.getPmId() !== null ? String(this.getPmId()) : null,
        pid: process.pid,
        reason,
        triggeredAt: new Date(),
      });
      await logAudit({
        action: "SYSTEM_RESTART_EVENT",
        resource: "SystemMonitor",
        resourceId: String(event._id),
        outcome: status === "error" ? "failure" : "success",
        metadata: {
          metricType: this.mode,
          cpuUsage: sample.cpuUsage,
          processCpuUsage: sample.processCpuUsage,
          threshold: this.threshold,
          status,
          pm2Managed: this.isPm2Managed(),
        },
      });
      sseHub.emitCpuRestart(event);
      return event;
    } catch (err) {
      logger.error("Failed to persist SystemRestart event", { error: err.message });
      return null;
    }
  }

  async tick() {
    try {
      const sample = this.sample();
      return await this.evaluateSample(sample);
    } catch (err) {
      logger.error("CPU monitor tick error", { error: err.message });
      return { action: "error", error: err.message };
    }
  }

  start() {
    if (this.timer) return;
    // Hydrate last restart timestamp from MongoDB so cooldown survives actual PM2 restarts
    SystemRestart.findOne({ status: "triggered" })
      .sort({ triggeredAt: -1 })
      .select("triggeredAt")
      .lean()
      .then((last) => {
        if (last?.triggeredAt) {
          this.lastRestartAt = new Date(last.triggeredAt).getTime();
        }
      })
      .catch(() => {});

    // Take initial baseline sample after short delay so delta is meaningful
    this.prevSystem = snapshotSystemCpuTimes();
    this.prevProcess = process.cpuUsage();
    this.prevHrTime = process.hrtime.bigint();

    this.timer = setInterval(() => {
      this.tick().catch((err) => logger.error("CPU monitor loop error", { error: err.message }));
    }, this.checkIntervalMs);
    if (typeof this.timer.unref === "function") this.timer.unref();

    logger.info("CPU monitor started", {
      mode: this.mode,
      threshold: this.threshold,
      checkIntervalMs: this.checkIntervalMs,
      cooldownMs: this.cooldownMs,
      pm2Managed: this.isPm2Managed(),
    });
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getMetrics() {
    const current = this.latestSample || this.sample();
    return {
      ...current,
      cooldownMs: this.cooldownMs,
      lastRestartAt: this.lastRestartAt ? new Date(this.lastRestartAt).toISOString() : null,
      history: this.history,
    };
  }
}

const cpuMonitorService = new CpuMonitorService();

module.exports = { CpuMonitorService, cpuMonitorService };
