const env = require("../config/env");
const ScheduledJob = require("../models/ScheduledJob");
const Message = require("../models/Message");
const { logAudit } = require("./auditService");
const logger = require("../utils/logger");

class SchedulerService {
  constructor(options = {}) {
    this.pollIntervalMs = options.pollIntervalMs ?? env.scheduler.pollIntervalMs;
    this.staleLockMs = options.staleLockMs ?? env.scheduler.staleLockMs;
    this.timer = null;
    this.runningTick = false;
  }

  async recover() {
    const staleThreshold = new Date(Date.now() - this.staleLockMs);
    const resetResult = await ScheduledJob.updateMany(
      { status: "Processing", lockedAt: { $lt: staleThreshold } },
      { $set: { status: "Pending", lockedAt: null, lastError: "Recovered after server restart" } }
    );

    if (resetResult.modifiedCount > 0) {
      logger.warn("Recovered stale Processing scheduled jobs", { count: resetResult.modifiedCount });
    }

    // Immediately process any pending jobs that became due while the server was offline
    await this.processDueJobs();
  }

  async claimAndExecuteOne(now = new Date()) {
    // Atomic claim ensures zero duplicate execution even across concurrent instances
    const job = await ScheduledJob.findOneAndUpdate(
      { status: "Pending", executeAt: { $lte: now } },
      { $set: { status: "Processing", lockedAt: now }, $inc: { attempts: 1 } },
      { sort: { executeAt: 1 }, new: true }
    );

    if (!job) return null;

    try {
      let messageDoc;
      try {
        messageDoc = await Message.create({
          content: job.message,
          scheduledJobId: job._id,
          scheduledFor: job.executeAt,
          timezone: job.timezone,
          insertedAt: new Date(),
          createdBy: job.createdBy || null,
          createdByEmail: job.createdByEmail || null,
        });
      } catch (err) {
        // Unique index on scheduledJobId guarantees idempotency if already inserted
        if (err.code === 11000) {
          messageDoc = await Message.findOne({ scheduledJobId: job._id });
        } else {
          throw err;
        }
      }

      job.status = "Completed";
      job.executedAt = new Date();
      job.lockedAt = null;
      job.messageId = messageDoc ? messageDoc._id : null;
      job.lastError = null;
      await job.save();

      await logAudit({
        action: "MESSAGE_EXECUTED",
        resource: "ScheduledJob",
        resourceId: String(job._id),
        outcome: "success",
        metadata: {
          messageId: messageDoc ? String(messageDoc._id) : null,
          scheduledFor: job.executeAt,
          timezone: job.timezone,
        },
      });

      logger.info("Executed scheduled message job", {
        jobId: String(job._id),
        messageId: messageDoc ? String(messageDoc._id) : null,
      });

      return job;
    } catch (err) {
      job.status = "Failed";
      job.lockedAt = null;
      job.lastError = err.message;
      await job.save();

      await logAudit({
        action: "MESSAGE_EXECUTED",
        resource: "ScheduledJob",
        resourceId: String(job._id),
        outcome: "failure",
        metadata: { error: err.message },
      });

      logger.error("Scheduled message job execution failed", {
        jobId: String(job._id),
        error: err.message,
      });

      return job;
    }
  }

  async processDueJobs(now = new Date()) {
    if (this.runningTick) return 0;
    this.runningTick = true;
    let processed = 0;

    try {
      while (true) {
        const result = await this.claimAndExecuteOne(now);
        if (!result) break;
        processed += 1;
        if (processed >= 50) break; // safety cap per tick
      }
      return processed;
    } finally {
      this.runningTick = false;
    }
  }

  start() {
    if (this.timer) return;
    this.recover().catch((err) => logger.error("Scheduler startup recovery failed", { error: err.message }));

    this.timer = setInterval(() => {
      this.processDueJobs().catch((err) => logger.error("Scheduler tick failed", { error: err.message }));
    }, this.pollIntervalMs);
    if (typeof this.timer.unref === "function") this.timer.unref();

    logger.info("Durable message scheduler started", {
      pollIntervalMs: this.pollIntervalMs,
      defaultTimezone: env.scheduler.defaultTimezone,
    });
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

const schedulerService = new SchedulerService();

module.exports = { SchedulerService, schedulerService };
