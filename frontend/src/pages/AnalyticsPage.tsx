import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Download, Search } from "lucide-react";
import { PieChart, Pie, Cell, Tooltip } from "recharts";
import { api, downloadAuthenticatedCsv, getApiErrorMessage } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import type { AggregatedUserRow, AnalyticsSummary, Pagination } from "@/types";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  PaginationBar,
} from "@/components/ui/Primitives";
import { formatCurrency, formatNumber } from "@/utils/format";

const PIE_COLORS = ["#1d4ed8", "#0f2942", "#0284c7", "#0d9488", "#64748b", "#94a3b8"];

function PieChartPanel({
  data,
}: {
  data: { name: string; count: number }[];
}) {
  if (data.length === 0) {
    return <EmptyState title="No data available" />;
  }
  const total = data.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="flex flex-col items-center gap-6 p-5 sm:flex-row sm:items-center">
      <div className="shrink-0 flex items-center justify-center">
        <PieChart width={200} height={200}>
          <Pie
            data={data}
            dataKey="count"
            nameKey="name"
            cx={100}
            cy={100}
            innerRadius={0}
            outerRadius={82}
            stroke="#ffffff"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {data.map((_entry, idx) => (
              <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            formatter={(val: number, name: string) => [
              `${formatNumber(val)} (${total > 0 ? ((val / total) * 100).toFixed(1) : "0"}%)`,
              name,
            ]}
          />
        </PieChart>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-2.5 text-xs">
        {data.map((item, idx) => {
          const pct = total > 0 ? ((item.count / total) * 100).toFixed(1) : "0.0";
          return (
            <li key={item.name} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 text-slate-700">
                <span
                  className="h-3 w-3 shrink-0 rounded-sm"
                  style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                />
                <span className="truncate font-medium" title={item.name}>
                  {item.name}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-xs text-slate-500">
                <strong className="font-semibold text-slate-900">{formatNumber(item.count)}</strong>{" "}
                ({pct}%)
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [minPolicies, setMinPolicies] = useState("0");
  const [sortBy, setSortBy] = useState<"totalPolicies" | "user">("totalPolicies");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  const { data: summary } = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: async () => (await api.get<{ success: boolean } & AnalyticsSummary>("/policies/analytics/summary")).data,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["agg-users", search, minPolicies, sortBy, sortDir, page],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AggregatedUserRow[]; pagination: Pagination }>(
        "/policies/aggregate/users",
        {
          params: {
            search: search || undefined,
            minPolicies: Number(minPolicies),
            sortBy,
            sortDir,
            page,
            limit: 20,
          },
        }
      );
      return res.data;
    },
  });

  function toggleExpand(userId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  async function handleExport() {
    setExporting(true);
    try {
      await downloadAuthenticatedCsv("/policies/aggregate/users/export", "policypilot-user-aggregation.csv");
    } finally {
      setExporting(false);
    }
  }

  const agentData = summary?.distributions.agents || [];
  const topCatData = (summary?.distributions.categories || []).slice(0, 6);

  return (
    <div>
      <PageHeader
        title="Policy Analytics & Aggregation"
        subtitle="Server-side MongoDB Aggregation Pipeline grouping policies by each user ($lookup, $unwind, $group, $project, $sort)."
        action={
          user?.role === "Admin" && (
            <Button variant="secondary" loading={exporting} onClick={handleExport}>
              <Download className="h-4 w-4" />
              Export Aggregation CSV
            </Button>
          )
        }
      />

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Policies by Agent" description="Distribution across insurance agents" />
          <PieChartPanel data={agentData} />
        </Card>

        <Card>
          <CardHeader title="Top 6 Policy Categories" description="Share of policies by line of business" />
          <PieChartPanel data={topCatData} />
        </Card>
      </div>

      {/* Aggregation filter bar */}
      <Card className="mb-4 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter aggregated users by name or email..."
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-600"
            />
          </div>
          <select
            value={minPolicies}
            onChange={(e) => {
              setPage(1);
              setMinPolicies(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="0">All users (0+ policies)</option>
            <option value="2">Multi-policy only (2+)</option>
            <option value="3">3+ policies</option>
          </select>
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(":");
              setSortBy(sb as "totalPolicies" | "user");
              setSortDir(sd as "desc" | "asc");
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="totalPolicies:desc">Policy Count (High–Low)</option>
            <option value="totalPolicies:asc">Policy Count (Low–High)</option>
            <option value="user:asc">User Name (A–Z)</option>
            <option value="user:desc">User Name (Z–A)</option>
          </select>
          <Button type="submit">Apply</Button>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Aggregated Policies per User"
          description="Click any row to expand associated policies, carriers, and categories"
        />
        {isLoading ? (
          <LoadingState label="Running MongoDB aggregation pipeline..." />
        ) : error ? (
          <div className="p-4">
            <ErrorBanner message={getApiErrorMessage(error)} />
          </div>
        ) : !data || data.data.length === 0 ? (
          <EmptyState title="No aggregated user records match your filter" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="w-10 px-4 py-3" />
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Email (Username)</th>
                    <th className="px-4 py-3">State</th>
                    <th className="px-4 py-3 text-right">Total Policies</th>
                    <th className="px-4 py-3 text-right">Total Premium</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((row) => {
                    const isOpen = expanded.has(row.userId);
                    return (
                      <Fragment key={row.userId}>
                        <tr
                          onClick={() => toggleExpand(row.userId)}
                          className="cursor-pointer hover:bg-slate-50"
                        >
                          <td className="px-4 py-3 text-slate-400">
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">{row.user}</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.email}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">{row.state || "—"}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                              {row.totalPolicies}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-800">
                            {formatCurrency(row.totalPremium)}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={6} className="px-10 py-3">
                              {row.policies.length === 0 ? (
                                <p className="text-xs text-slate-500">No policies linked to this user.</p>
                              ) : (
                                <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                                  <table className="w-full text-left text-xs">
                                    <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                                      <tr>
                                        <th className="px-3 py-2">Policy #</th>
                                        <th className="px-3 py-2">Carrier</th>
                                        <th className="px-3 py-2">Category</th>
                                        <th className="px-3 py-2">Type</th>
                                        <th className="px-3 py-2 text-right">Premium</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {row.policies.map((p) => (
                                        <tr key={p.policyNumber}>
                                          <td className="px-3 py-1.5 font-mono text-brand-600">{p.policyNumber}</td>
                                          <td className="px-3 py-1.5 text-slate-700">{p.carrier || "—"}</td>
                                          <td className="px-3 py-1.5 text-slate-700">{p.category || "—"}</td>
                                          <td className="px-3 py-1.5 text-slate-600">{p.policyType || "—"}</td>
                                          <td className="px-3 py-1.5 text-right tabular-nums text-slate-800">
                                            {formatCurrency(p.premiumAmount)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>
    </div>
  );
}
