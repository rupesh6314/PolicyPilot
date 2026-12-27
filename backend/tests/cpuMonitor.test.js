const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { CpuMonitorService } = require("../src/services/cpuMonitorService");
const SystemRestart = require("../src/models/SystemRestart");
require("../src/models");

const TEST_DB_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/policypilot_test";

describe("CPU Monitor Service (Task 2.1 — controlled test without real CPU stress)", () => {
  before(async () => {
    await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 8000 });
  });

  after(async () => {
    await SystemRestart.deleteMany({});
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await SystemRestart.deleteMany({});
  });

  const makeSample = (cpuUsage) => ({
    cpuUsage,
    systemCpuUsage: cpuUsage,
    processCpuUsage: Math.min(100, cpuUsage / 4),
    processCpuSingleCore: cpuUsage / 2,
    metricMode: "system",
    threshold: 70,
    cores: 4,
    memoryRssMb: 80,
    heapUsedMb: 40,
    uptimeSeconds: 10,
    serverStatus: "running",
    pm2Managed: false,
    lastCheckedAt: new Date().toISOString(),
    warning: cpuUsage >= 59.5 && cpuUsage < 70,
    breached: cpuUsage >= 70,
  });

  it("keeps server running when CPU is below 70% threshold", async () => {
    let restarted = 0;
    const monitor = new CpuMonitorService({
      threshold: 70,
      cooldownMs: 1000,
      restartHandler: async () => {
        restarted += 1;
      },
    });

    const res1 = await monitor.evaluateSample(makeSample(45));
    const res2 = await monitor.evaluateSample(makeSample(62));

    assert.equal(res1.action, "none");
    assert.equal(res2.action, "none");
    assert.equal(restarted, 0);
    assert.equal(await SystemRestart.countDocuments(), 0);
  });

  it("triggers restart handler and persists event at 70% threshold", async () => {
    let triggeredSample = null;
    const monitor = new CpuMonitorService({
      threshold: 70,
      cooldownMs: 60000,
      restartHandler: async (sample) => {
        triggeredSample = sample;
      },
    });

    const res = await monitor.evaluateSample(makeSample(70));
    assert.equal(res.action, "triggered_custom");
    assert.equal(triggeredSample.cpuUsage, 70);

    const events = await SystemRestart.find().lean();
    assert.equal(events.length, 1);
    assert.equal(events[0].status, "triggered");
    assert.equal(events[0].cpuUsage, 70);
  });

  it("prevents repeated restart loops using cooldown period", async () => {
    let count = 0;
    const monitor = new CpuMonitorService({
      threshold: 70,
      cooldownMs: 60000,
      restartHandler: async () => {
        count += 1;
      },
    });

    const first = await monitor.evaluateSample(makeSample(72.5));
    const second = await monitor.evaluateSample(makeSample(85.0));

    assert.equal(first.action, "triggered_custom");
    assert.equal(second.action, "cooldown_skipped");
    assert.equal(count, 1);

    const skipped = await SystemRestart.find({ status: "cooldown_skipped" }).lean();
    assert.equal(skipped.length, 1);
  });

  it("honestly logs simulated_not_pm2_managed when not running under PM2", async () => {
    const monitor = new CpuMonitorService({
      threshold: 70,
      autoRestart: true,
      cooldownMs: 60000,
    });
    // Force standalone detection
    monitor.isPm2Managed = () => false;

    const res = await monitor.evaluateSample(makeSample(78.4));
    assert.equal(res.action, "not_pm2_managed");
    const ev = await SystemRestart.findOne().lean();
    assert.equal(ev.status, "simulated_not_pm2_managed");
  });
});
