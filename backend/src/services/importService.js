const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { Worker } = require("worker_threads");
const { parse } = require("csv-parse/sync");
const XLSX = require("xlsx");

const env = require("../config/env");
const ImportJob = require("../models/ImportJob");
const { autoDetectColumnMapping, getMissingRequiredFields, TARGET_FIELD_DEFINITIONS } = require("../constants/columnMapping");
const { sseHub } = require("./sseService");
const { logAudit } = require("./auditService");
const logger = require("../utils/logger");

function previewSpreadsheet(filePath, originalName) {
  const ext = path.extname(originalName || filePath).toLowerCase();
  let rows = [];
  let headers = [];

  if (ext === ".csv") {
    const content = fs.readFileSync(filePath, "utf8");
    rows = parse(content, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
      trim: false,
      relax_column_count: true,
    });
    headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  } else {
    const workbook = XLSX.readFile(filePath, { cellDates: true, raw: false });
    const sheetName = workbook.SheetNames[0];
    if (sheetName) {
      rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "", raw: false });
      headers = rows.length > 0 ? Object.keys(rows[0]) : [];
    }
  }

  const detectedMapping = autoDetectColumnMapping(headers);
  const missingRequiredFields = getMissingRequiredFields(detectedMapping);

  return {
    filename: originalName,
    fileExtension: ext,
    totalRows: rows.length,
    headers,
    sampleRows: rows.slice(0, 15),
    detectedMapping,
    missingRequiredFields,
    targetFields: TARGET_FIELD_DEFINITIONS,
  };
}

function startImportJob({ file, customMapping = null, user = null, req = null }) {
  const ext = path.extname(file.originalname || file.path).toLowerCase();
  const jobId = `IMP-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  return ImportJob.create({
    jobId,
    filename: file.originalname,
    storedPath: file.path,
    mimeType: file.mimetype || null,
    fileSize: file.size,
    fileExtension: ext,
    status: "Pending",
    columnMapping: customMapping || {},
    uploadedBy: user ? user._id : null,
    uploadedByEmail: user ? user.email : "system",
  }).then((job) => {
    logAudit({
      req,
      actor: user,
      action: "IMPORT_STARTED",
      resource: "ImportJob",
      resourceId: job.jobId,
      metadata: { filename: job.filename, fileSize: job.fileSize },
    });

    // Spawn Worker Thread off the main event loop
    const workerPath = path.resolve(__dirname, "../workers/importWorker.js");
    const worker = new Worker(workerPath, {
      workerData: {
        filePath: file.path,
        fileExtension: ext,
        mongodbUri: env.mongodbUri,
        importJobObjectId: String(job._id),
        customMapping,
        batchSize: env.importBatchSize,
      },
    });

    let finished = false;
    let updateQueue = Promise.resolve();

    const enqueueUpdate = (fn) => {
      updateQueue = updateQueue.then(fn).catch((err) => {
        logger.error("Failed updating ImportJob state", { jobId, error: err.message });
      });
    };

    worker.on("message", (msg) => {
      if (msg.type === "progress") {
        const progressPayload = {
          jobId: job.jobId,
          status: msg.status,
          totalRecords: msg.totalRecords,
          processedRecords: msg.processedRecords,
          remainingRecords: msg.remainingRecords ?? Math.max(0, (msg.totalRecords || 0) - (msg.processedRecords || 0)),
          successfulRecords: msg.successfulRecords,
          failedRecords: msg.failedRecords,
          duplicateRecords: msg.duplicateRecords,
          entityCounts: msg.entityCounts,
          totalErrors: msg.totalErrors,
          percentComplete: msg.totalRecords > 0 ? Number(((msg.processedRecords / msg.totalRecords) * 100).toFixed(1)) : 0,
          batchIndex: msg.batchIndex,
          totalBatches: msg.totalBatches,
          batchRowStart: msg.batchRowStart,
          batchRowEnd: msg.batchRowEnd,
          batchInserted: msg.batchInserted,
          batchDuplicates: msg.batchDuplicates,
          batchFailed: msg.batchFailed,
          batchDurationMs: msg.batchDurationMs,
          rowsPerSec: msg.rowsPerSec,
          etaSeconds: msg.etaSeconds,
        };
        sseHub.emitImportProgress(job.jobId, progressPayload);

        enqueueUpdate(async () => {
          await ImportJob.updateOne(
            { _id: job._id },
            {
              $set: {
                status: msg.status,
                columnMapping: msg.columnMapping,
                totalRecords: msg.totalRecords,
                processedRecords: msg.processedRecords,
                successfulRecords: msg.successfulRecords,
                failedRecords: msg.failedRecords,
                duplicateRecords: msg.duplicateRecords,
                entityCounts: msg.entityCounts,
                errors: msg.errors,
                totalErrors: msg.totalErrors,
                startedAt: job.startedAt || new Date(),
              },
            }
          );
        });
      } else if (msg.type === "done") {
        finished = true;
        enqueueUpdate(async () => {
          await ImportJob.updateOne(
            { _id: job._id },
            {
              $set: {
                status: msg.status,
                columnMapping: msg.columnMapping,
                totalRecords: msg.totalRecords,
                processedRecords: msg.processedRecords,
                successfulRecords: msg.successfulRecords,
                failedRecords: msg.failedRecords,
                duplicateRecords: msg.duplicateRecords,
                entityCounts: msg.entityCounts,
                errors: msg.errors,
                totalErrors: msg.totalErrors,
                completedAt: new Date(),
                durationMs: msg.durationMs,
              },
            }
          );

          sseHub.emitImportProgress(job.jobId, {
            jobId: job.jobId,
            status: msg.status,
            totalRecords: msg.totalRecords,
            processedRecords: msg.processedRecords,
            remainingRecords: 0,
            successfulRecords: msg.successfulRecords,
            failedRecords: msg.failedRecords,
            duplicateRecords: msg.duplicateRecords,
            entityCounts: msg.entityCounts,
            totalErrors: msg.totalErrors,
            durationMs: msg.durationMs,
            batchIndex: msg.batchIndex ?? msg.totalBatches,
            totalBatches: msg.totalBatches,
            rowsPerSec: msg.rowsPerSec,
            etaSeconds: 0,
            percentComplete: 100,
            completed: true,
          });

          await logAudit({
            actor: user,
            action: "IMPORT_COMPLETED",
            resource: "ImportJob",
            resourceId: job.jobId,
            outcome: msg.status === "Failed" ? "failure" : "success",
            metadata: {
              filename: job.filename,
              status: msg.status,
              totalRecords: msg.totalRecords,
              successfulRecords: msg.successfulRecords,
              failedRecords: msg.failedRecords,
              duplicateRecords: msg.duplicateRecords,
              durationMs: msg.durationMs,
            },
          });
        });
      } else if (msg.type === "error") {
        finished = true;
        enqueueUpdate(async () => {
          await ImportJob.updateOne(
            { _id: job._id },
            {
              $set: {
                status: "Failed",
                failureReason: msg.message,
                completedAt: new Date(),
              },
            }
          );
          sseHub.emitImportProgress(job.jobId, {
            jobId: job.jobId,
            status: "Failed",
            failureReason: msg.message,
            completed: true,
          });
          await logAudit({
            actor: user,
            action: "IMPORT_FAILED",
            resource: "ImportJob",
            resourceId: job.jobId,
            outcome: "failure",
            metadata: { filename: job.filename, reason: msg.message },
          });
        });
      }
    });

    worker.on("error", (err) => {
      if (finished) return;
      finished = true;
      logger.error("Import worker crashed", { jobId, error: err.message });
      enqueueUpdate(async () => {
        await ImportJob.updateOne(
          { _id: job._id },
          {
            $set: {
              status: "Failed",
              failureReason: err.message,
              completedAt: new Date(),
            },
          }
        );
        sseHub.emitImportProgress(job.jobId, {
          jobId: job.jobId,
          status: "Failed",
          failureReason: err.message,
          completed: true,
        });
      });
    });

    worker.on("exit", (code) => {
      if (!finished && code !== 0) {
        logger.error("Import worker exited abnormally", { jobId, code });
        enqueueUpdate(async () => {
          await ImportJob.updateOne(
            { _id: job._id },
            {
              $set: {
                status: "Failed",
                failureReason: `Worker exited with code ${code}`,
                completedAt: new Date(),
              },
            }
          );
          sseHub.emitImportProgress(job.jobId, {
            jobId: job.jobId,
            status: "Failed",
            failureReason: `Worker exited with code ${code}`,
            completed: true,
          });
        });
      }
    });

    return job;
  });
}

module.exports = { previewSpreadsheet, startImportJob };
