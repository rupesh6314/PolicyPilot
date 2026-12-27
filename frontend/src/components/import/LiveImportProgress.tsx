import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  Cpu,
  Database,
  FileSpreadsheet,
  ArrowUpRight,
  Eye,
  Loader2,
  Activity,
  RotateCcw,
} from "lucide-react";
import { Badge, Button, ErrorBanner } from "@/components/ui/Primitives";
import { formatBytes, formatNumber } from "@/utils/format";

export interface ImportProgressPayload {
  jobId: string;
  status: string;
  totalRecords: number;
  processedRecords: number;
  remainingRecords?: number;
  successfulRecords: number;
  failedRecords: number;
  duplicateRecords: number;
  totalErrors: number;
  percentComplete: number;
  durationMs?: number;
  failureReason?: string | null;
  batchIndex?: number;
  totalBatches?: number;
  batchRowStart?: number;
  batchRowEnd?: number;
  batchInserted?: number;
  batchDuplicates?: number;
  batchFailed?: number;
  batchDurationMs?: number;
  rowsPerSec?: number;
  etaSeconds?: number | null;
  entityCounts?: {
    agents: number;
    users: number;
    userAccounts: number;
    categories: number;
    carriers: number;
    policies: number;
  };
  completed?: boolean;
}

export interface BatchFeedEntry {
  batchIndex: number;
  rowStart: number;
  rowEnd: number;
  inserted: number;
  duplicates: number;
  failed: number;
  durationMs: number;
}

// Smoothly interpolates toward the real server value via requestAnimationFrame (never fakes progress)
function useAnimatedNumber(target: number, durationMs = 260): number {
  const [display, setDisplay] = useState(target);
  const displayRef = useRef(target);

  useEffect(() => {
    const start = displayRef.current;
    if (start === target) return;
    const startTime = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3); // cubic ease-out
      const next = start + (target - start) * eased;
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        displayRef.current = target;
        setDisplay(target);
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return display;
}

interface LiveImportProgressProps {
  progress: ImportProgressPayload;
  filename: string;
  fileSize?: number;
  batchFeed: BatchFeedEntry[];
  sseStatus: "connecting" | "live" | "reconnecting" | "closed";
  onInspect: (jobId: string) => void;
  onReset: () => void;
}

export function LiveImportProgress({
  progress,
  filename,
  fileSize,
  batchFeed,
  sseStatus,
  onInspect,
  onReset,
}: LiveImportProgressProps) {
  const isDone = Boolean(progress.completed) || ["Completed", "Partially Completed", "Failed"].includes(progress.status);
  const isFailed = progress.status === "Failed";
  const isPartial = progress.status === "Partially Completed";

  const total = progress.totalRecords || 0;
  const inserted = progress.successfulRecords || 0;
  const duplicates = progress.duplicateRecords || 0;
  const failed = progress.failedRecords || 0;
  const processed = progress.processedRecords || 0;
  const remaining = progress.remainingRecords ?? Math.max(0, total - processed);

  const animInserted = Math.round(useAnimatedNumber(inserted));
  const animRemaining = Math.round(useAnimatedNumber(remaining));
  const animSkippedFailed = Math.round(useAnimatedNumber(duplicates + failed));
  const animPercent = useAnimatedNumber(progress.percentComplete || 0);

  const insertedPct = total > 0 ? Math.min(100, (inserted / total) * 100) : 0;
  const duplicatesPct = total > 0 ? Math.min(100 - insertedPct, (duplicates / total) * 100) : 0;
  const failedPct = total > 0 ? Math.min(100 - insertedPct - duplicatesPct, (failed / total) * 100) : 0;

  const collections = [
    { label: "Agents", value: progress.entityCounts?.agents ?? 0, max: Math.max(1, progress.entityCounts?.agents ?? 0) },
    { label: "Users", value: progress.entityCounts?.users ?? 0, max: Math.max(1, total) },
    { label: "Accounts", value: progress.entityCounts?.userAccounts ?? 0, max: Math.max(1, total) },
    { label: "Categories", value: progress.entityCounts?.categories ?? 0, max: Math.max(1, progress.entityCounts?.categories ?? 0) },
    { label: "Carriers", value: progress.entityCounts?.carriers ?? 0, max: Math.max(1, progress.entityCounts?.carriers ?? 0) },
    { label: "Policies", value: progress.entityCounts?.policies ?? 0, max: Math.max(1, total) },
  ];

  const steps = [
    { label: "Validated", state: "done" as const },
    { label: "Mapped", state: "done" as const },
    { label: isDone ? (isFailed ? "Import Failed" : "Inserted to DB") : "Inserting to MongoDB", state: isDone ? (isFailed ? "error" as const : "done" as const) : "active" as const },
    { label: "Summary", state: isDone ? "done" as const : "pending" as const },
  ];

  const nextBatchIndex = (progress.batchIndex || 0) + 1;
  const totalBatches = progress.totalBatches || 0;

  return (
    <div className="space-y-4">
      {/* 1. 4-Step Animated Pipeline Stepper */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          {steps.map((s, idx) => (
            <div key={s.label} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-all ${
                    s.state === "done"
                      ? "bg-emerald-600 text-white"
                      : s.state === "error"
                        ? "bg-rose-600 text-white"
                        : s.state === "active"
                          ? "step-pulse-ring border-2 border-brand-600 bg-white text-brand-600"
                          : "border-2 border-slate-300 bg-white text-slate-400"
                  }`}
                >
                  {s.state === "done" ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : s.state === "error" ? (
                    <AlertCircle className="h-4 w-4" />
                  ) : s.state === "active" ? (
                    <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
                  ) : (
                    idx + 1
                  )}
                </div>
                <span
                  className={`whitespace-nowrap text-[11px] font-medium ${
                    s.state === "active" ? "text-slate-900" : s.state === "done" ? "text-slate-700" : "text-slate-400"
                  }`}
                >
                  {s.label}
                </span>
              </div>
              {idx < steps.length - 1 && (
                <div className="mx-3 mb-5 h-0.5 flex-1 overflow-hidden rounded bg-slate-200">
                  <div
                    className={`h-full transition-all duration-500 ${
                      s.state === "done"
                        ? idx === 1 && !isDone
                          ? "w-full bg-brand-600"
                          : "w-full bg-emerald-500"
                        : "w-0"
                    }`}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 2. Hero Multi-Segment Live Progress Card */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
              isFailed ? "bg-rose-50 text-rose-600" : isDone ? "bg-emerald-50 text-emerald-600" : "bg-blue-50 text-brand-600"
            }`}>
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {filename}
                {fileSize ? <span className="ml-1.5 font-normal text-slate-500">({formatBytes(fileSize)})</span> : null}
              </p>
              <p className="font-mono text-[11px] text-slate-500">Job {progress.jobId}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {!isDone && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  sseStatus === "reconnecting"
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    sseStatus === "reconnecting" ? "animate-ping bg-amber-500" : "animate-pulse bg-emerald-500"
                  }`}
                />
                {sseStatus === "reconnecting" ? "Reconnecting..." : "SSE Live Stream"}
              </span>
            )}
            <Badge status={progress.status} />
            <span className="min-w-[68px] text-right text-2xl font-bold tabular-nums tracking-tight text-slate-900">
              {animPercent.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Multi-segment bar with animated diagonal striped remaining track */}
        <div
          className={`progress-remaining-stripes ${!isDone ? "is-animating" : ""} flex h-4 w-full overflow-hidden rounded-full border border-slate-200`}
        >
          {insertedPct > 0 && (
            <div
              className="h-full bg-emerald-500 transition-all duration-300 ease-out"
              style={{ width: `${insertedPct}%` }}
              title={`Inserted: ${inserted}`}
            />
          )}
          {duplicatesPct > 0 && (
            <div
              className="h-full bg-amber-400 transition-all duration-300 ease-out"
              style={{ width: `${duplicatesPct}%` }}
              title={`Duplicates: ${duplicates}`}
            />
          )}
          {failedPct > 0 && (
            <div
              className="h-full bg-rose-500 transition-all duration-300 ease-out"
              style={{ width: `${failedPct}%` }}
              title={`Failed: ${failed}`}
            />
          )}
        </div>

        {/* Legend */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Inserted: <strong className="tabular-nums text-slate-900">{formatNumber(animInserted)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Duplicates: <strong className="tabular-nums text-slate-900">{formatNumber(duplicates)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Failed: <strong className="tabular-nums text-slate-900">{formatNumber(failed)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              Left to insert: <strong className="tabular-nums text-slate-900">{formatNumber(animRemaining)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <Activity className="h-3.5 w-3.5 text-brand-600" />
            <span className="tabular-nums">
              {progress.rowsPerSec ? `${formatNumber(progress.rowsPerSec)} records/sec` : "Measuring throughput..."}
              {totalBatches > 0
                ? ` · Batch ${isDone ? totalBatches : Math.min(progress.batchIndex || batchFeed.length, totalBatches)} of ${totalBatches}`
                : ""}
              {isDone && progress.durationMs
                ? ` · Finished in ${(progress.durationMs / 1000).toFixed(2)}s`
                : progress.etaSeconds && progress.etaSeconds > 0
                  ? ` · Est. ${progress.etaSeconds}s left`
                  : ""}
            </span>
          </div>
        </div>

        {progress.failureReason && (
          <div className="mt-3">
            <ErrorBanner message={progress.failureReason} />
          </div>
        )}
      </div>

      {/* 3. Four Bold Animated KPI Counter Tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 border-t-[3px] border-t-blue-500 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Records</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">{formatNumber(total)}</p>
          <p className="mt-1 text-[11px] text-slate-500">Rows parsed from file</p>
        </div>

        <div className="rounded-lg border border-slate-200 border-t-[3px] border-t-emerald-500 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Inserted Into DB</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-bold tabular-nums text-emerald-700">{formatNumber(animInserted)}</p>
          </div>
          {progress.batchInserted && progress.batchInserted > 0 && !isDone ? (
            <span className="mt-1 inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <ArrowUpRight className="h-3 w-3" />+{progress.batchInserted} this batch
            </span>
          ) : (
            <p className="mt-1 text-[11px] text-slate-500">
              {isDone ? "Committed to MongoDB" : "Awaiting batch write..."}
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 border-t-[3px] border-t-slate-500 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Left To Insert</p>
          <div className="mt-1.5 flex items-center gap-2">
            <p className="text-2xl font-bold tabular-nums text-slate-900">{formatNumber(animRemaining)}</p>
            {!isDone && <Clock className="h-4 w-4 animate-pulse text-slate-400" />}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {animRemaining === 0 && isDone ? "All rows processed" : "Remaining in queue"}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 border-t-[3px] border-t-rose-500 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Skipped / Failed</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">{formatNumber(animSkippedFailed)}</p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            <span className="text-amber-700">{formatNumber(duplicates)} dup</span>
            {" · "}
            <span className={failed > 0 ? "font-medium text-rose-600" : ""}>{formatNumber(failed)} err</span>
          </p>
        </div>
      </div>

      {/* 4. Hybrid Panel: Animated Worker Pipeline Flow + Live Batch Feed */}
      <div className="grid gap-4 lg:grid-cols-5">
        {/* Left: Animated Flow Diagram */}
        <div className="flex flex-col justify-center rounded-lg border border-slate-200 bg-white p-4 lg:col-span-2">
          <p className="mb-3 text-xs font-semibold text-slate-800">Worker Thread Pipeline</p>
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <span className="text-[10px] font-medium text-slate-600">File</span>
            </div>

            <div className="relative h-0.5 flex-1 rounded bg-slate-200">
              {!isDone && (
                <>
                  <span className="flow-dot absolute -top-[3px] h-2 w-2 rounded-full bg-brand-600 shadow-sm" />
                  <span className="flow-dot-delay absolute -top-[3px] h-2 w-2 rounded-full bg-blue-400" />
                </>
              )}
              {isDone && !isFailed && <div className="h-full w-full rounded bg-emerald-500" />}
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                  !isDone
                    ? "border-blue-300 bg-blue-50 text-brand-600"
                    : isFailed
                      ? "border-rose-300 bg-rose-50 text-rose-600"
                      : "border-emerald-300 bg-emerald-50 text-emerald-600"
                }`}
              >
                <Cpu className={`h-5 w-5 ${!isDone ? "animate-pulse" : ""}`} />
              </div>
              <span className="text-[10px] font-medium text-slate-600">Worker</span>
            </div>

            <div className="relative h-0.5 flex-1 rounded bg-slate-200">
              {!isDone && (
                <>
                  <span className="flow-dot absolute -top-[3px] h-2 w-2 rounded-full bg-emerald-500 shadow-sm" />
                  <span className="flow-dot-delay absolute -top-[3px] h-2 w-2 rounded-full bg-emerald-300" />
                </>
              )}
              {isDone && !isFailed && <div className="h-full w-full rounded bg-emerald-500" />}
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                  isDone && !isFailed
                    ? "border-emerald-300 bg-emerald-50 text-emerald-600"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <Database className="h-5 w-5" />
              </div>
              <span className="text-[10px] font-medium text-slate-600">MongoDB</span>
            </div>
          </div>
          <p className="mt-3 text-center text-[11px] text-slate-500">
            {isDone
              ? isPartial
                ? "Completed with validation errors reported"
                : isFailed
                  ? "Stopped — no invalid data saved"
                  : "All batches committed via bulkWrite"
              : "Non-blocking chunked bulkWrite active"}
          </p>
        </div>

        {/* Right: Live Batch Feed */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-800">Live Batch Feed</p>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              isDone ? "bg-slate-100 text-slate-600" : "bg-blue-50 text-brand-600"
            }`}>
              {isDone ? `${batchFeed.length} batches finished` : "Streaming live"}
            </span>
          </div>

          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {!isDone && totalBatches > 0 && nextBatchIndex <= totalBatches && (
              <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2 text-blue-800">
                <span className="inline-flex items-center gap-2 font-medium">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
                  Batch {nextBatchIndex} of {totalBatches} · Writing to MongoDB...
                </span>
                <span className="text-[11px] text-blue-600">Processing</span>
              </div>
            )}

            {batchFeed.length === 0 && !isDone && (
              <p className="py-4 text-center text-[11px] text-slate-400">
                Parsing spreadsheet and preparing first batch...
              </p>
            )}

            {batchFeed.map((b) => (
              <div
                key={b.batchIndex}
                className="batch-slide-in flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50/70 px-3 py-1.5"
              >
                <span className="inline-flex items-center gap-2 text-slate-700">
                  {b.failed > 0 ? (
                    <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  )}
                  <span>
                    <strong className="text-slate-900">Batch {b.batchIndex}</strong> · Rows {b.rowStart}–{b.rowEnd}
                  </span>
                </span>
                <span className="tabular-nums text-[11px] text-slate-600">
                  <span className="font-medium text-emerald-700">{b.inserted} inserted</span>
                  {b.duplicates > 0 && <span className="text-amber-700"> · {b.duplicates} dup</span>}
                  {b.failed > 0 && <span className="text-rose-600"> · {b.failed} failed</span>}
                  <span className="text-slate-400"> · {(b.durationMs / 1000).toFixed(2)}s</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. 6 MongoDB Collections Mini-Progress Strip */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <p className="mb-2.5 text-xs font-semibold text-slate-700">
          New Documents Inserted Per Collection
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {collections.map((c) => {
            const pct = c.value > 0 ? Math.min(100, Math.max(8, (c.value / c.max) * 100)) : 0;
            return (
              <div key={c.label} className="rounded-md border border-slate-200 bg-slate-50/50 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-slate-600">{c.label}</span>
                  <span className="font-semibold tabular-nums text-slate-900">{formatNumber(c.value)}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      c.label === "Policies" || c.label === "Users" ? "bg-emerald-500" : "bg-brand-600"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. Completion Actions */}
      {isDone && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={() => onInspect(progress.jobId)}>
            <Eye className="h-3.5 w-3.5" />
            Inspect Full Summary & Errors ({progress.totalErrors || 0})
          </Button>
          <Button size="sm" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Upload Another File
          </Button>
          <Link
            to="/policies"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            View Policies →
          </Link>
        </div>
      )}
    </div>
  );
}
