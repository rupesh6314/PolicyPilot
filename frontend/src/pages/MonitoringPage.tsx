import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Cpu, AlertTriangle, Server, MemoryStick } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
} from "recharts";
import { api, getApiErrorMessage, getSseToken } from "@/services/api";
import type { CpuSample, Pagination, SystemMetricsResponse, SystemRestartEvent } from "@/types";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatCard,
} from "@/components/ui/Primitives";
import { formatDateTime } from "@/utils/format";

export function MonitoringPage() {
  const queryClient = useQueryClient();
  const [liveSample, setLiveSample] = useState<CpuSample | null>(null);
  const [history, setHistory] = useState<CpuSample[]>([]);
  const [sseConnected, setSseConnected] = useState(false);

  const { data: initialMetrics, isLoading, error } = useQuery({
    queryKey: ["system-metrics"],
    queryFn: async () => {
      const res = await api.get<{ success: boolean } & SystemMetricsResponse>("/system/metrics");
      return res.data;
    },
  });

  const { data: restarts } = useQuery({
    queryKey: ["system-restarts"],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: SystemRestartEvent[]; pagination: Pagination }>(
        "/system/restarts"
      );
      return res.data;
    },
  });

  useEffect(() => {
    if (initialMetrics) {
      setLiveSample(initialMetrics);
      setHistory(initialMetrics.history || []);
    }
  }, [initialMetrics]);

  useEffect(() => {
    let es: EventSource | null = null;
    let cancelled = false;

    getSseToken()
      .then((sseToken) => {
        if (cancelled) return;
        es = new EventSource(`/api/system/metrics/stream?token=${encodeURIComponent(sseToken)}`);
        es.onopen = () => setSseConnected(true);
        es.addEventListener("metric", (evt) => {
          try {
            const payload = JSON.parse((evt as MessageEvent).data) as CpuSample & { history?: CpuSample[] };
            setLiveSample(payload);
            if (Array.isArray(payload.history)) {
              setHistory(payload.history);
            } else {
              setHistory((prev) => [...prev.slice(-59), payload]);
            }
          } catch {
            // ignore
          }
        });
        es.addEventListener("restart", () => {
          queryClient.invalidateQueries({ queryKey: ["system-restarts"] });
        });
        es.onerror = () => {
          setSseConnected(false);
        };
      })
      .catch(() => setSseConnected(false));

    return () => {
      cancelled = true;
      if (es) es.close();
    };
  }, [queryClient]);

  if (isLoading && !liveSample) return <LoadingState label="Connecting to CPU monitoring stream..." />;
  if (error) return <ErrorBanner message={getApiErrorMessage(error)} />;

  const current = liveSample || initialMetrics!;
  const threshold = current?.threshold ?? 70;
  const chartData = history.map((s) => ({
    time: new Date(s.lastCheckedAt).toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    systemCpu: s.systemCpuUsage,
    processCpu: s.processCpuUsage,
  }));

  const isWarning = current.cpuUsage >= threshold * 0.85;
  const isBreached = current.cpuUsage >= threshold;

  return (
    <div>
      <PageHeader
        title="System Monitoring"
        subtitle="Continuous real-time CPU utilization monitoring via Server-Sent Events (70% restart threshold policy)."
        action={
          <div className="flex items-center gap-2">
            <Badge
              status={sseConnected ? "running" : "warning"}
              label={sseConnected ? "SSE Live Stream Connected" : "Connecting..."}
            />
            <Badge
              status={current.pm2Managed ? "healthy" : "simulated_not_pm2_managed"}
              label={current.pm2Managed ? "PM2 Managed" : "Standalone Mode"}
            />
          </div>
        }
      />

      {isBreached ? (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            CPU utilization ({current.cpuUsage.toFixed(1)}%) has reached the {threshold}% restart threshold.
          </span>
        </div>
      ) : isWarning ? (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Warning: CPU utilization ({current.cpuUsage.toFixed(1)}%) is approaching the {threshold}% restart threshold.
          </span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={`Monitored CPU (${current.metricMode})`}
          value={`${current.cpuUsage.toFixed(1)}%`}
          hint={`Threshold: ${threshold}% · ${current.cores} cores`}
          icon={<Cpu className="h-4 w-4" />}
          tone={isBreached ? "rose" : isWarning ? "amber" : "blue"}
        />
        <StatCard
          label="Node.js Process CPU"
          value={`${current.processCpuUsage.toFixed(1)}%`}
          hint={`Single-core equiv: ${current.processCpuSingleCore.toFixed(1)}%`}
          icon={<Activity className="h-4 w-4" />}
          tone="slate"
        />
        <StatCard
          label="Memory (RSS / Heap)"
          value={`${current.memoryRssMb} MB`}
          hint={`Heap used: ${current.heapUsedMb} MB`}
          icon={<MemoryStick className="h-4 w-4" />}
          tone="emerald"
        />
        <StatCard
          label="Server Status"
          value={current.serverStatus}
          hint={`Uptime: ${Math.floor(current.uptimeSeconds / 60)}m ${current.uptimeSeconds % 60}s`}
          icon={<Server className="h-4 w-4" />}
          tone={current.serverStatus === "running" ? "emerald" : "amber"}
        />
      </div>

      {/* Live CPU chart */}
      <Card className="mt-6">
        <CardHeader
          title="Real-Time CPU Utilization History"
          description={`Last checked: ${formatDateTime(current.lastCheckedAt)} · Horizontal dashed line indicates ${threshold}% restart threshold`}
        />
        <div className="h-80 p-4">
          {chartData.length === 0 ? (
            <EmptyState title="Waiting for CPU metric samples..." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#64748b" }} />
                <Tooltip formatter={(val: number) => [`${val.toFixed(2)}%`]} />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <ReferenceLine
                  y={threshold}
                  stroke="#dc2626"
                  strokeDasharray="6 4"
                  label={{ value: `${threshold}% Threshold`, fill: "#dc2626", fontSize: 11, position: "insideTopRight" }}
                />
                <Line
                  type="monotone"
                  dataKey="systemCpu"
                  name="System CPU %"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="processCpu"
                  name="Node.js Process CPU %"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      {/* Restart History */}
      <Card className="mt-6">
        <CardHeader
          title="Restart Event History"
          description="Every threshold breach recorded honestly with PM2 management status and cooldown tracking"
        />
        {!restarts || restarts.data.length === 0 ? (
          <EmptyState
            title="No restart events recorded"
            description="No CPU threshold breaches (>= 70%) have occurred since deployment."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Metric</th>
                  <th className="px-4 py-3 text-right">CPU %</th>
                  <th className="px-4 py-3 text-right">Process %</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">PM2</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {restarts.data.map((ev) => (
                  <tr key={ev._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDateTime(ev.triggeredAt)}</td>
                    <td className="px-4 py-3 text-xs capitalize text-slate-700">{ev.metricType}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-rose-700">{ev.cpuUsage.toFixed(1)}%</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">{ev.processCpuUsage.toFixed(1)}%</td>
                    <td className="px-4 py-3">
                      <Badge status={ev.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{ev.pm2Managed ? "Yes" : "No"}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{ev.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
