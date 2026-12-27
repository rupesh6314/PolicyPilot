const mongoose = require("mongoose");
const { z } = require("zod");
const env = require("../config/env");
const ScheduledJob = require("../models/ScheduledJob");
const Message = require("../models/Message");
const { parseScheduledDateTime } = require("../utils/dateUtils");
const { logAudit } = require("../services/auditService");
const { AppError } = require("../middleware/errorMiddleware");

const scheduleSchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(2000, "Message cannot exceed 2000 characters"),
  day: z.string().trim().min(1, "day (YYYY-MM-DD) is required"),
  time: z.string().trim().min(1, "time (HH:mm) is required"),
  timezone: z.string().trim().optional(),
});

// Mandatory Task 2.2: POST /api/messages/schedule
async function scheduleMessage(req, res, next) {
  try {
    const parsed = scheduleSchema.parse(req.body);
    const timezone = parsed.timezone || env.scheduler.defaultTimezone;

    const dtResult = parseScheduledDateTime(parsed.day, parsed.time, timezone);
    if (!dtResult.valid) {
      throw new AppError(dtResult.error, 400);
    }

    if (dtResult.executeAt.getTime() <= Date.now()) {
      throw new AppError("Scheduled date and time must be strictly in the future", 400);
    }

    const job = await ScheduledJob.create({
      message: parsed.message,
      scheduledDay: parsed.day,
      scheduledTime: dtResult.normalizedTime,
      timezone: dtResult.timezone,
      executeAt: dtResult.executeAt,
      status: "Pending",
      createdBy: req.user ? req.user._id : null,
      createdByEmail: req.user ? req.user.email : null,
    });

    await logAudit({
      req,
      action: "MESSAGE_SCHEDULED",
      resource: "ScheduledJob",
      resourceId: String(job._id),
      outcome: "success",
      metadata: {
        day: job.scheduledDay,
        time: job.scheduledTime,
        timezone: job.timezone,
        executeAt: job.executeAt,
      },
    });

    res.status(201).json({
      success: true,
      message: "Message scheduled successfully",
      data: job,
    });
  } catch (err) {
    next(err);
  }
}

async function listScheduledJobs(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const status = req.query.status ? String(req.query.status).trim() : null;

    const filter = {};
    if (status && status !== "all") {
      filter.status = status;
    }

    const [items, total, counts] = await Promise.all([
      ScheduledJob.find(filter)
        .sort({ executeAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ScheduledJob.countDocuments(filter),
      ScheduledJob.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);

    const statusSummary = counts.reduce(
      (acc, cur) => ({ ...acc, [cur._id]: cur.count }),
      { Pending: 0, Processing: 0, Completed: 0, Failed: 0, Cancelled: 0 }
    );

    res.json({
      success: true,
      data: items,
      statusSummary,
      defaultTimezone: env.scheduler.defaultTimezone,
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

async function listMessages(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

    const [items, total] = await Promise.all([
      Message.find()
        .populate("scheduledJobId", "scheduledDay scheduledTime timezone status executedAt")
        .sort({ insertedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Message.countDocuments(),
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

async function cancelScheduledJob(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid scheduled job identifier", 400);
    }

    const updated = await ScheduledJob.findOneAndUpdate(
      { _id: id, status: "Pending" },
      { $set: { status: "Cancelled", cancelledAt: new Date() } },
      { new: true }
    );

    if (!updated) {
      throw new AppError("Only Pending scheduled jobs can be cancelled", 409);
    }

    await logAudit({
      req,
      action: "MESSAGE_CANCELLED",
      resource: "ScheduledJob",
      resourceId: String(updated._id),
      outcome: "success",
    });

    res.json({
      success: true,
      message: "Scheduled message cancelled",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

async function retryScheduledJob(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid scheduled job identifier", 400);
    }

    const job = await ScheduledJob.findById(id);
    if (!job) {
      throw new AppError("Scheduled job not found", 404);
    }
    if (!["Failed", "Cancelled"].includes(job.status)) {
      throw new AppError("Only Failed or Cancelled jobs can be retried", 409);
    }

    let executeAt = job.executeAt;
    if (req.body && req.body.day && req.body.time) {
      const tz = req.body.timezone || job.timezone || env.scheduler.defaultTimezone;
      const dtResult = parseScheduledDateTime(req.body.day, req.body.time, tz);
      if (!dtResult.valid) {
        throw new AppError(dtResult.error, 400);
      }
      if (dtResult.executeAt.getTime() <= Date.now()) {
        throw new AppError("Rescheduled date/time must be in the future", 400);
      }
      job.scheduledDay = req.body.day;
      job.scheduledTime = dtResult.normalizedTime;
      job.timezone = dtResult.timezone;
      executeAt = dtResult.executeAt;
    } else if (executeAt.getTime() < Date.now()) {
      // Immediate retry executes on the next scheduler poll
      executeAt = new Date(Date.now() + 2000);
    }

    job.executeAt = executeAt;
    job.status = "Pending";
    job.lastError = null;
    job.lockedAt = null;
    job.cancelledAt = null;
    await job.save();

    await logAudit({
      req,
      action: "MESSAGE_RETRIED",
      resource: "ScheduledJob",
      resourceId: String(job._id),
      outcome: "success",
      metadata: { executeAt: job.executeAt },
    });

    res.json({
      success: true,
      message: "Scheduled job queued for retry",
      data: job,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  scheduleMessage,
  listScheduledJobs,
  listMessages,
  cancelScheduledJob,
  retryScheduledJob,
};
