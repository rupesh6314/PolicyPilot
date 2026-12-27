import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Users,
  FileText,
  Building2,
  Layers,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  DollarSign,
  ArrowRight,
  Info,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { api, getApiErrorMessage } from "@/services/api";
import type { AnalyticsSummary } from "@/types";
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
import { formatCurrency, formatDateTime, formatNumber } from "@/utils/format";

export function DashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: async () => {
      const res = await api.get<{ success: boolean } & AnalyticsSummary>("/policies/analytics/summary");
      return res.data;
    },
  });

  if (isLoading) return <LoadingState label="Loading dashboard metrics..." />;
  if (error || !data) return <ErrorBanner message={getApiErrorMessage(error, "Failed to load dashboard")} />;

  const { kpis, expiry, distributions, recentImports } = data;
  const topCarriers = distributions.carriers.slice(0, 8).map((c) => ({
    name: c.name.length > 22 ? `${c.name.slice(0, 22)}…` : c.name,
    fullName: c.name,
    count: c.count,
  }));
  const topCategories = distributions.categories.slice(0, 8).map((c) => ({
    name: c.name.length > 20 ? `${c.name.slice(0, 20)}…` : c.name,
    fullName: c.name,
    count: c.count,
  }));

  return (
    <div>
      <PageHeader
        title="Operations Dashboard"
        subtitle="Live portfolio metrics aggregated directly from MongoDB collections."
        action={
          <Link
            to="/import"
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Import Dataset
            <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Unique Customers"
          value={formatNumber(kpis.totalUsers)}
          hint={`${formatNumber(kpis.multiPolicyUsers)} hold multiple policies`}
          icon={<Users className="h-4 w-4" />}
          tone="blue"
        />
        <StatCard
          label="Total Policies"
          value={formatNumber(kpis.totalPolicies)}
          hint={`Across ${formatNumber(kpis.totalAgents)} agents`}
          icon={<FileText className="h-4 w-4" />}
          tone="blue"
        />
        <StatCard
          label="Carriers & Categories"
          value={`${kpis.totalCarriers} / ${kpis.totalCategories}`}
          hint="Unique insurance carriers & LOBs"
          icon={<Building2 className="h-4 w-4" />}
          tone="slate"
        />
        <StatCard
          label="Total Premium"
          value={formatCurrency(kpis.totalPremium)}
          hint="Sum of imported premium amounts"
          icon={<DollarSign className="h-4 w-4" />}
          tone="emerald"
        />
      </div>

      {/* Expiry insights strip */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Policies"
          value={formatNumber(expiry.active)}
          hint="End date >= today"
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="emerald"
        />
        <StatCard
          label="Expiring ≤ 30 Days"
          value={formatNumber(expiry.expiring30Days)}
          hint={`${formatNumber(expiry.expiring60Days)} within 60 days`}
          icon={<CalendarClock className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Expired Policies"
          value={formatNumber(expiry.expired)}
          hint="End date before today"
          icon={<AlertTriangle className="h-4 w-4" />}
          tone="rose"
        />
        <StatCard
          label="Missing End Date"
          value={formatNumber(expiry.missingEndDate)}
          hint="Never assumed active"
          icon={<Layers className="h-4 w-4" />}
          tone="slate"
        />
      </div>

      {expiry.dateRange.minEndDate && expiry.dateRange.maxEndDate && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-800">
          <Info className="h-4 w-4 shrink-0" />
          <span>
            Imported policy dates span <strong>{expiry.dateRange.minStartDate}</strong> to{" "}
            <strong>{expiry.dateRange.maxEndDate}</strong>. Statuses reflect real calendar comparisons against today.
          </span>
        </div>
      )}

      {/* Charts */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Top Carriers by Policy Count"
            description="MongoDB aggregation grouped by policy carrier"
          />
          <div className="h-72 p-4">
            {topCarriers.length === 0 ? (
              <EmptyState title="No policy data imported yet" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCarriers} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip
                    formatter={(val: number) => [formatNumber(val), "Policies"]}
                    labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || ""}
                  />
                  <Bar dataKey="count" fill="#2563eb" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Policy Distribution by Category (LOB)"
            description="Top lines of business across imported policies"
          />
          <div className="h-72 p-4">
            {topCategories.length === 0 ? (
              <EmptyState title="No category data available" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCategories} margin={{ bottom: 45, left: 0, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    angle={-30}
                    textAnchor="end"
                    interval={0}
                    tick={{ fontSize: 10, fill: "#334155" }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip
                    formatter={(val: number) => [formatNumber(val), "Policies"]}
                    labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || ""}
                  />
                  <Bar dataKey="count" fill="#0f2942" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Recent Imports */}
      <Card className="mt-6">
        <CardHeader
          title="Recent Import Activity"
          description="Latest spreadsheet uploads processed via Worker Threads"
          action={
            <Link to="/import" className="text-xs font-medium text-brand-600 hover:underline">
              View all imports
            </Link>
          }
        />
        {recentImports.length === 0 ? (
          <EmptyState
            title="No imports recorded yet"
            description="Upload a CSV or Excel file from the Data Import page to populate policies."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Job ID</th>
                  <th className="px-5 py-2.5">Filename</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Inserted</th>
                  <th className="px-5 py-2.5 text-right">Duplicates</th>
                  <th className="px-5 py-2.5 text-right">Failed</th>
                  <th className="px-5 py-2.5">Uploaded At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentImports.map((job) => (
                  <tr key={job._id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs text-slate-700">{job.jobId}</td>
                    <td className="px-5 py-3 text-slate-800">{job.filename}</td>
                    <td className="px-5 py-3">
                      <Badge status={job.status} />
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-emerald-700">
                      {formatNumber(job.successfulRecords)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-600">
                      {formatNumber(job.duplicateRecords)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-rose-600">
                      {formatNumber(job.failedRecords)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(job.createdAt)}</td>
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
