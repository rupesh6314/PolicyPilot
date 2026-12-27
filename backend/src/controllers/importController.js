const fs = require("fs");
const ImportJob = require("../models/ImportJob");
const { previewSpreadsheet, startImportJob } = require("../services/importService");
const { TARGET_FIELD_DEFINITIONS, DEFAULT_CSV_TO_FIELD_MAP } = require("../constants/columnMapping");
const { sseHub, setupSseResponse, sendSseEvent } = require("../services/sseService");
const { sendCsvDownload } = require("../services/exportService");
const { logAudit } = require("../services/auditService");
const { formatDateYMD } = require("../utils/dateUtils");
const { AppError } = require("../middleware/errorMiddleware");

async function getDefaultMapping(_req, res) {
  res.json({
    success: true,
    targetFields: TARGET_FIELD_DEFINITIONS,
    defaultCsvMap: DEFAULT_CSV_TO_FIELD_MAP,
  });
}

async function previewImport(req, res, next) {
  try {
    if (!req.file) {
      throw new AppError("Please upload a .csv, .xlsx, or .xls file", 400);
    }
    const preview = previewSpreadsheet(req.file.path, req.file.originalname);
    res.json({
      success: true,
      fileSize: req.file.size,
      ...preview,
    });
  } catch (err) {
    next(err);
  } finally {
    if (req.file && req.file.path) {
      fs.unlink(req.file.path, () => {});
    }
  }
}

async function uploadAndImport(req, res, next) {
  try {
    if (!req.file) {
      throw new AppError("Please upload a .csv, .xlsx, or .xls file under field name 'file'", 400);
    }

    let customMapping = null;
    if (req.body && req.body.columnMapping) {
      try {
        customMapping = typeof req.body.columnMapping === "string"
          ? JSON.parse(req.body.columnMapping)
          : req.body.columnMapping;
      } catch {
        throw new AppError("columnMapping must be valid JSON", 400);
      }
    }

    const job = await startImportJob({
      file: req.file,
      customMapping,
      user: req.user,
      req,
    });

    res.status(202).json({
      success: true,
      message: "Import job accepted and processing in Worker Thread",
      jobId: job.jobId,
      status: job.status,
      filename: job.filename,
      fileSize: job.fileSize,
      progressStreamUrl: `/api/import/jobs/${job.jobId}/progress`,
    });
  } catch (err) {
    next(err);
  }
}

async function listImportJobs(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const status = req.query.status ? String(req.query.status).trim() : null;

    const filter = {};
    if (status && status !== "all") {
      filter.status = status;
    }

    const [items, total] = await Promise.all([
      ImportJob.find(filter)
        .select("-storedPath -errors")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ImportJob.countDocuments(filter),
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

async function getImportJobById(req, res, next) {
  try {
    const { id } = req.params;
    const query = id.startsWith("IMP-") ? { jobId: id } : { _id: id };
    const job = await ImportJob.findOne(query).select("-storedPath").lean();
    if (!job) {
      throw new AppError("Import job not found", 404);
    }
    res.json({ success: true, data: job });
  } catch (err) {
    next(err);
  }
}

async function streamImportProgress(req, res, next) {
  try {
    const { id } = req.params;
    const query = id.startsWith("IMP-") ? { jobId: id } : { _id: id };
    const job = await ImportJob.findOne(query).select("-storedPath").lean();
    if (!job) {
      throw new AppError("Import job not found", 404);
    }

    setupSseResponse(res);

    const terminalStates = new Set(["Completed", "Partially Completed", "Failed"]);
    const initialPayload = {
      jobId: job.jobId,
      status: job.status,
      totalRecords: job.totalRecords,
      processedRecords: job.processedRecords,
      remainingRecords: Math.max(0, (job.totalRecords || 0) - (job.processedRecords || 0)),
      successfulRecords: job.successfulRecords,
      failedRecords: job.failedRecords,
      duplicateRecords: job.duplicateRecords,
      entityCounts: job.entityCounts,
      totalErrors: job.totalErrors,
      durationMs: job.durationMs,
      failureReason: job.failureReason,
      percentComplete: job.totalRecords > 0 ? Math.round((job.processedRecords / job.totalRecords) * 100) : 0,
      completed: terminalStates.has(job.status),
    };

    sendSseEvent(res, "progress", initialPayload);
    if (terminalStates.has(job.status)) {
      res.end();
      return;
    }

    const onProgress = (payload) => {
      sendSseEvent(res, "progress", payload);
      if (payload.completed || terminalStates.has(payload.status)) {
        cleanup();
        res.end();
      }
    };

    const heartbeat = setInterval(() => {
      res.write(": heartbeat\n\n");
    }, 15000);

    const cleanup = () => {
      clearInterval(heartbeat);
      sseHub.off(`import:${job.jobId}`, onProgress);
    };

    sseHub.on(`import:${job.jobId}`, onProgress);
    req.on("close", cleanup);
  } catch (err) {
    next(err);
  }
}

async function exportImportJobsCsv(req, res, next) {
  try {
    const status = req.query.status ? String(req.query.status).trim() : null;
    const filter = {};
    if (status && status !== "all") {
      filter.status = status;
    }

    const jobs = await ImportJob.find(filter)
      .select("-storedPath -errors")
      .sort({ createdAt: -1 })
      .lean();

    await logAudit({
      req,
      action: "DATA_EXPORT",
      resource: "ImportJob",
      outcome: "success",
      metadata: { format: "csv", rowCount: jobs.length },
    });

    sendCsvDownload(
      res,
      `policypilot-import-summaries-${formatDateYMD(new Date())}.csv`,
      [
        { label: "Job ID", value: "jobId" },
        { label: "Filename", value: "filename" },
        { label: "File Size (Bytes)", value: "fileSize" },
        { label: "Status", value: "status" },
        { label: "Total Records", value: "totalRecords" },
        { label: "Processed Records", value: "processedRecords" },
        { label: "Inserted Policies", value: "successfulRecords" },
        { label: "Duplicates Skipped", value: "duplicateRecords" },
        { label: "Failed Records", value: "failedRecords" },
        { label: "Duration (ms)", value: (j) => j.durationMs ?? "" },
        { label: "Uploaded By", value: (j) => j.uploadedByEmail || "system" },
        { label: "Created At", value: (j) => (j.createdAt ? new Date(j.createdAt).toISOString() : "") },
        { label: "Completed At", value: (j) => (j.completedAt ? new Date(j.completedAt).toISOString() : "") },
      ],
      jobs
    );
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDefaultMapping,
  previewImport,
  uploadAndImport,
  listImportJobs,
  getImportJobById,
  streamImportProgress,
  exportImportJobsCsv,
};
