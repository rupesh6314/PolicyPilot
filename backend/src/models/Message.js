const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    scheduledJobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ScheduledJob",
      unique: true,
      sparse: true,
      default: undefined,
    },
    scheduledFor: { type: Date, default: null },
    timezone: { type: String, default: "Asia/Kolkata" },
    insertedAt: { type: Date, default: Date.now, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "AuthUser", default: null },
    createdByEmail: { type: String, default: null },
  },
  { timestamps: true, collection: "messages" }
);

module.exports = mongoose.model("Message", messageSchema);
