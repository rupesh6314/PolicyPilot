const mongoose = require("mongoose");

const scheduledJobSchema = new mongoose.Schema(
  {
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    scheduledDay: { type: String, required: true, trim: true },
    scheduledTime: { type: String, required: true, trim: true },
    timezone: { type: String, required: true, default: "Asia/Kolkata" },
    executeAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["Pending", "Processing", "Completed", "Failed", "Cancelled"],
      default: "Pending",
      index: true,
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
    lockedAt: { type: Date, default: null },
    executedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    messageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "AuthUser", default: null },
    createdByEmail: { type: String, default: null },
  },
  { timestamps: true, collection: "scheduled_jobs" }
);

scheduledJobSchema.index({ status: 1, executeAt: 1 });

module.exports = mongoose.model("ScheduledJob", scheduledJobSchema);
