import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  FileSpreadsheet,
  ArrowRight,
  RotateCcw,
  Eye,
  X,
  Download,
} from "lucide-react";
import { api, downloadAuthenticatedCsv, getApiErrorMessage, getSseToken } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import type { ImportJobRecord, Pagination } from "@/types";
import {
  LiveImportProgress,
  type BatchFeedEntry,
  type ImportProgressPayload,
} from "@/components/import/LiveImportProgress";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  PaginationBar,
} from "@/components/ui/Primitives";
import { formatBytes, formatDateTime, formatNumber } from "@/utils/format";

interface PreviewResponse {
  filename: string;
  fileSize: number;
  fileExtension: string;
  totalRows: number;
  headers: string[];
  sampleRows: Record<string, string>[];
  detectedMapping: Record<string, string>;
  missingRequiredFields: string[];
  targetFields: { key: string; label: string; collection: string; required: boolean }[];
}

export function DataImportPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sseRef = useRef<EventSource | null>(null);

  const [step, setStep] = useState<"select" | "mapping" | "processing" | "done">("select");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<ImportProgressPayload | null>(null);
  const [batchFeed, setBatchFeed] = useState<BatchFeedEntry[]>([]);
  const [sseStatus, setSseStatus] = useState<"connecting" | "live" | "reconnecting" | "closed">("closed");
  const [error, setError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [startingImport, setStartingImport] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [selectedJob, setSelectedJob] = useState<ImportJobRecord | null>(null);
  const [exportingHistory, setExportingHistory] = useState(false);

  async function handleExportHistory() {
    setExportingHistory(true);
    try {
      await downloadAuthenticatedCsv("/import/jobs/export", "policypilot-import-summaries.csv");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to export import summaries"));
    } finally {
      setExportingHistory(false);
    }
  }

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: ["import-jobs", historyPage],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: ImportJobRecord[]; pagination: Pagination }>(
        "/import/jobs",
        { params: { page: historyPage, limit: 10 } }
      );
      return res.data;
    },
  });

  useEffect(() => {
    return () => {
      if (sseRef.current) {
        sseRef.current.close();
        sseRef.current = null;
      }
    };
  }, []);

  // Warn before closing tab while a live import is actively processing
  useEffect(() => {
    if (step !== "processing") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [step]);

  function validateFile(file: File): string | null {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      return "Unsupported file type. Please choose a .csv, .xlsx, or .xls file.";
    }
    if (file.size > 25 * 1024 * 1024) {
      return "File exceeds 25 MB upload limit.";
    }
    return null;
  }

  async function handleFileChosen(file: File) {
    setError(null);
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSelectedFile(file);
    setLoadingPreview(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post<PreviewResponse>("/import/preview", fd);
      setPreview(res.data);
      setMapping(res.data.detectedMapping || {});
      setStep("mapping");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to preview spreadsheet"));
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleStartImport() {
    if (!selectedFile || !preview) return;
    setError(null);

    const missing = preview.targetFields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label);
    if (missing.length > 0) {
      setError(`Please map all required fields: ${missing.join(", ")}`);
      return;
    }

    setStartingImport(true);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("columnMapping", JSON.stringify(mapping));
      const res = await api.post<{ success: boolean; jobId: string; status: string }>("/import", fd);
      const jobId = res.data.jobId;

      setBatchFeed([]);
      setProgress({
        jobId,
        status: res.data.status,
        totalRecords: preview.totalRows,
        processedRecords: 0,
        remainingRecords: preview.totalRows,
        successfulRecords: 0,
        failedRecords: 0,
        duplicateRecords: 0,
        totalErrors: 0,
        percentComplete: 0,
      });
      setSseStatus("connecting");
      setStep("processing");

      // Connect to live SSE stream using short-lived stream token
      const sseToken = await getSseToken();
      if (sseRef.current) sseRef.current.close();
      const es = new EventSource(`/api/import/jobs/${jobId}/progress?token=${encodeURIComponent(sseToken)}`);
      sseRef.current = es;

      es.onopen = () => setSseStatus("live");

      es.addEventListener("progress", (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent).data) as ImportProgressPayload;
          setProgress(payload);
          if (payload.batchIndex && payload.batchIndex > 0 && payload.batchRowStart && payload.batchRowEnd) {
            const entry: BatchFeedEntry = {
              batchIndex: payload.batchIndex,
              rowStart: payload.batchRowStart,
              rowEnd: payload.batchRowEnd,
              inserted: payload.batchInserted ?? 0,
              duplicates: payload.batchDuplicates ?? 0,
              failed: payload.batchFailed ?? 0,
              durationMs: payload.batchDurationMs ?? 0,
            };
            setBatchFeed((prev) =>
              prev.some((b) => b.batchIndex === entry.batchIndex) ? prev : [entry, ...prev]
            );
          }
          if (payload.completed || ["Completed", "Partially Completed", "Failed"].includes(payload.status)) {
            setStep("done");
            setSseStatus("closed");
            es.close();
            sseRef.current = null;
            queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
            queryClient.invalidateQueries({ queryKey: ["analytics-summary"] });
          }
        } catch {
          // ignore malformed SSE chunk
        }
      });

      es.onerror = () => {
        setSseStatus("reconnecting");
        // Re-sync job status from REST in case it already finished before disconnect
        api
          .get<{ success: boolean; data: ImportJobRecord }>(`/import/jobs/${jobId}`)
          .then((check) => {
            const j = check.data.data;
            if (["Completed", "Partially Completed", "Failed"].includes(j.status)) {
              setProgress({
                jobId: j.jobId,
                status: j.status,
                totalRecords: j.totalRecords,
                processedRecords: j.processedRecords,
                remainingRecords: Math.max(0, j.totalRecords - j.processedRecords),
                successfulRecords: j.successfulRecords,
                failedRecords: j.failedRecords,
                duplicateRecords: j.duplicateRecords,
                entityCounts: j.entityCounts,
                totalErrors: j.totalErrors || 0,
                durationMs: j.durationMs || undefined,
                failureReason: j.failureReason,
                percentComplete: j.totalRecords > 0 ? Number(((j.processedRecords / j.totalRecords) * 100).toFixed(1)) : 100,
                completed: true,
              });
              setStep("done");
              setSseStatus("closed");
              es.close();
              sseRef.current = null;
              queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
              queryClient.invalidateQueries({ queryKey: ["analytics-summary"] });
            }
          })
          .catch(() => {});
      };
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to start import job"));
    } finally {
      setStartingImport(false);
    }
  }

  function resetWizard() {
    if (sseRef.current) {
      sseRef.current.close();
      sseRef.current = null;
    }
    setStep("select");
    setSelectedFile(null);
    setPreview(null);
    setMapping({});
    setProgress(null);
    setBatchFeed([]);
    setSseStatus("closed");
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function inspectJob(jobId: string) {
    try {
      const res = await api.get<{ success: boolean; data: ImportJobRecord }>(`/import/jobs/${jobId}`);
      setSelectedJob(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load job details"));
    }
  }

  return (
    <div>
      <PageHeader
        title="Data Import"
        subtitle="Upload CSV or Excel insurance datasets processed off the main event loop via Node.js Worker Threads."
        action={
          step !== "select" && (
            <Button variant="secondary" onClick={resetWizard}>
              <RotateCcw className="h-4 w-4" />
              New Import
            </Button>
          )
        }
      />

      {!isAdmin && (
        <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your role is <strong>Operator</strong>. You can view import history and error reports below, while file uploads require an <strong>Admin</strong> account.
        </div>
      )}

      {isAdmin && (
        <Card className="mb-6">
          <CardHeader
            title="Import Wizard"
            description="Select → Validate → Preview → Column Mapping → Background Worker → Live SSE Summary"
          />

          <div className="p-5">
            {error && (
              <div className="mb-4">
                <ErrorBanner message={error} />
              </div>
            )}

            {step === "select" && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFileChosen(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  dragActive ? "border-brand-600 bg-blue-50" : "border-slate-300 bg-slate-50/60 hover:border-brand-500"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileChosen(f);
                  }}
                />
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-brand-600">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {loadingPreview ? "Parsing spreadsheet preview..." : "Drop your CSV or Excel file here, or click to browse"}
                </p>
                <p className="mt-1 text-xs text-slate-500">Supports .csv, .xlsx, .xls up to 25 MB</p>
              </div>
            )}

            {step === "mapping" && preview && selectedFile && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                    <div>
                      <p className="font-medium text-slate-900">{selectedFile.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatBytes(selectedFile.size)} · {formatNumber(preview.totalRows)} rows · {preview.headers.length} columns
                      </p>
                    </div>
                  </div>
                  <Button loading={startingImport} onClick={handleStartImport}>
                    Confirm & Start Worker Import
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>

                {/* Column mapping grid */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Column Mapping</h4>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {preview.targetFields.map((field) => (
                      <div key={field.key} className="rounded-md border border-slate-200 p-2.5">
                        <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
                          <span>
                            {field.label}
                            {field.required && <span className="ml-0.5 text-rose-500">*</span>}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">{field.collection}</span>
                        </label>
                        <select
                          value={mapping[field.key] || ""}
                          onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-brand-600"
                        >
                          <option value="">— Not mapped —</option>
                          {preview.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sample rows preview */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Data Preview (first {preview.sampleRows.length} rows)
                  </h4>
                  <div className="max-h-60 overflow-auto rounded-md border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-slate-600">
                        <tr>
                          {preview.headers.slice(0, 10).map((h) => (
                            <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {preview.sampleRows.slice(0, 8).map((row, idx) => (
                          <tr key={idx}>
                            {preview.headers.slice(0, 10).map((h) => (
                              <td key={h} className="whitespace-nowrap px-3 py-1.5 text-slate-700">
                                {row[h] || "—"}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {(step === "processing" || step === "done") && progress && (
              <LiveImportProgress
                progress={progress}
                filename={selectedFile?.name || "Uploaded file"}
                fileSize={selectedFile?.size}
                batchFeed={batchFeed}
                sseStatus={sseStatus}
                onInspect={inspectJob}
                onReset={resetWizard}
              />
            )}
          </div>
        </Card>
      )}

      {/* Import History */}
      <Card>
        <CardHeader
          title="Import History"
          description="Audit trail of every background spreadsheet import job"
          action={
            isAdmin && (
              <Button variant="secondary" size="sm" loading={exportingHistory} onClick={handleExportHistory}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            )
          }
        />
        {historyLoading ? (
          <LoadingState label="Loading import history..." />
        ) : !history || history.data.length === 0 ? (
          <EmptyState title="No import jobs found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Job ID</th>
                    <th className="px-4 py-3">Filename</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Inserted</th>
                    <th className="px-4 py-3 text-right">Duplicates</th>
                    <th className="px-4 py-3 text-right">Failed</th>
                    <th className="px-4 py-3">Uploaded</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.data.map((job) => (
                    <tr key={job._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{job.jobId}</td>
                      <td className="px-4 py-3 text-xs text-slate-800">
                        <div>{job.filename}</div>
                        <div className="text-[11px] text-slate-400">{formatBytes(job.fileSize)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge status={job.status} />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">{formatNumber(job.totalRecords)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-emerald-700">{formatNumber(job.successfulRecords)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-blue-700">{formatNumber(job.duplicateRecords)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-rose-600">{formatNumber(job.failedRecords)}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(job.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => inspectJob(job.jobId)}
                          className="text-xs font-medium text-brand-600 hover:underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={history.pagination.page}
              totalPages={history.pagination.totalPages}
              total={history.pagination.total}
              onPageChange={setHistoryPage}
            />
          </>
        )}
      </Card>

      {/* Job Detail Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Import Job {selectedJob.jobId}</h3>
                <p className="text-xs text-slate-500">{selectedJob.filename}</p>
              </div>
              <button onClick={() => setSelectedJob(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge status={selectedJob.status} />
                <span className="text-slate-500">By {selectedJob.uploadedByEmail || "system"}</span>
                {selectedJob.durationMs !== undefined && selectedJob.durationMs !== null && (
                  <span className="text-slate-500">· {(selectedJob.durationMs / 1000).toFixed(2)}s</span>
                )}
              </div>
              {selectedJob.failureReason && <ErrorBanner message={selectedJob.failureReason} />}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-slate-50 p-2.5">Total: <strong>{selectedJob.totalRecords}</strong></div>
                <div className="rounded bg-emerald-50 p-2.5">Inserted: <strong>{selectedJob.successfulRecords}</strong></div>
                <div className="rounded bg-blue-50 p-2.5">Duplicates: <strong>{selectedJob.duplicateRecords}</strong></div>
              </div>
              {selectedJob.entityCounts && (
                <div className="rounded border border-slate-200 p-3">
                  <p className="mb-1.5 font-semibold text-slate-700">New Entity Documents Created</p>
                  <div className="grid grid-cols-3 gap-2 text-slate-600">
                    <div>Agents: <strong>{selectedJob.entityCounts.agents}</strong></div>
                    <div>Users: <strong>{selectedJob.entityCounts.users}</strong></div>
                    <div>Accounts: <strong>{selectedJob.entityCounts.userAccounts}</strong></div>
                    <div>Categories: <strong>{selectedJob.entityCounts.categories}</strong></div>
                    <div>Carriers: <strong>{selectedJob.entityCounts.carriers}</strong></div>
                    <div>Policies: <strong>{selectedJob.entityCounts.policies}</strong></div>
                  </div>
                </div>
              )}
              <div>
                <p className="mb-1.5 font-semibold text-slate-700">
                  Error Details ({selectedJob.totalErrors || 0} total)
                </p>
                {!selectedJob.errors || selectedJob.errors.length === 0 ? (
                  <p className="text-emerald-700">No row validation or import errors recorded.</p>
                ) : (
                  <div className="max-h-48 overflow-auto rounded border border-slate-200">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-2.5 py-1.5">Row</th>
                          <th className="px-2.5 py-1.5">Field</th>
                          <th className="px-2.5 py-1.5">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedJob.errors.map((err, i) => (
                          <tr key={i}>
                            <td className="px-2.5 py-1.5 font-mono">{err.row}</td>
                            <td className="px-2.5 py-1.5 font-mono">{err.field || "—"}</td>
                            <td className="px-2.5 py-1.5 text-rose-700">{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
