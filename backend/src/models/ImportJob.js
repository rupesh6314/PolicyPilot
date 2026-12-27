const mongoose = require("mongoose");

const importErrorSchema = new mongoose.Schema(
  {
    row: { type: Number, required: true },
    policyNumber: { type: String, default: null },
    email: { type: String, default: null },
    field: { type: String, default: null },
    message: { type: String, required: true },
  },
  { _id: false }
);

const importJobSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, unique: true, index: true },
    filename: { type: String, required: true },
    storedPath: { type: String, required: true },
    mimeType: { type: String, default: null },
    fileSize: { type: Number, required: true },
    fileExtension: { type: String, required: true },
    totalRecords: { type: Number, default: 0 },
    processedRecords: { type: Number, default: 0 },
    successfulRecords: { type: Number, default: 0 },
    failedRecords: { type: Number, default: 0 },
    duplicateRecords: { type: Number, default: 0 },
    updatedRecords: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["Pending", "Processing", "Completed", "Partially Completed", "Failed"],
      default: "Pending",
      index: true,
    },
    columnMapping: { type: mongoose.Schema.Types.Mixed, default: {} },
    entityCounts: {
      agents: { type: Number, default: 0 },
      users: { type: Number, default: 0 },
      userAccounts: { type: Number, default: 0 },
      categories: { type: Number, default: 0 },
      carriers: { type: Number, default: 0 },
      policies: { type: Number, default: 0 },
    },
    errors: { type: [importErrorSchema], default: [] },
    totalErrors: { type: Number, default: 0 },
    failureReason: { type: String, default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "AuthUser", default: null },
    uploadedByEmail: { type: String, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
  },
  { timestamps: true, collection: "import_jobs", suppressReservedKeysWarning: true }
);

module.exports = mongoose.model("ImportJob", importJobSchema);
