import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, Download, FileText, UserSearch } from "lucide-react";
import { api, downloadAuthenticatedCsv, getApiErrorMessage } from "@/services/api";
import type { CustomerRecord, Pagination, PolicyRecord } from "@/types";
import { useAuth } from "@/context/AuthContext";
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
import { formatCurrency } from "@/utils/format";

export function PoliciesPage() {
  const { user } = useAuth();
  // Task 1.3 username/email lookup state
  const [usernameQuery, setUsernameQuery] = useState("");
  const [searchBy, setSearchBy] = useState<"email" | "firstName">("email");
  const [lookupResult, setLookupResult] = useState<{
    searched: boolean;
    loading: boolean;
    error: string | null;
    profile: CustomerRecord | null;
    policies: PolicyRecord[];
  }>({ searched: false, loading: false, error: null, profile: null, policies: [] });

  // General policy table filters
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [carrierId, setCarrierId] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [status, setStatus] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState("policyEndDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const { data: filterOptions } = useQuery({
    queryKey: ["filter-options"],
    queryFn: async () => (await api.get("/policies/filters/options")).data,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["policies", q, carrierId, categoryId, status, startDate, endDate, sortBy, sortDir, page],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: PolicyRecord[]; pagination: Pagination }>("/policies", {
        params: {
          q: q || undefined,
          carrierId: carrierId !== "all" ? carrierId : undefined,
          categoryId: categoryId !== "all" ? categoryId : undefined,
          status: status !== "all" ? status : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          sortBy,
          sortDir,
          page,
          limit: 20,
        },
      });
      return res.data;
    },
  });

  async function handleUsernameSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!usernameQuery.trim()) return;
    setLookupResult({ searched: true, loading: true, error: null, profile: null, policies: [] });
    try {
      const res = await api.get<{
        success: boolean;
        user: CustomerRecord;
        policies: PolicyRecord[];
      }>("/policies/search", {
        params: { username: usernameQuery.trim(), searchBy },
      });
      setLookupResult({
        searched: true,
        loading: false,
        error: null,
        profile: res.data.user,
        policies: res.data.policies,
      });
    } catch (err) {
      setLookupResult({
        searched: true,
        loading: false,
        error: getApiErrorMessage(err, "No matching user found"),
        profile: null,
        policies: [],
      });
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (carrierId !== "all") params.set("carrierId", carrierId);
      if (categoryId !== "all") params.set("categoryId", categoryId);
      if (status !== "all") params.set("status", status);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      await downloadAuthenticatedCsv(`/policies/export?${params.toString()}`, "policypilot-policies.csv");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Policies"
        subtitle="Search policies by username (email) and explore the full policy register."
        action={
          user?.role === "Admin" && (
            <Button variant="secondary" loading={exporting} onClick={handleExport}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          )
        }
      />

      {/* Task 1.3 Direct Username / Email Search Card */}
      <Card className="mb-6">
        <CardHeader
          title="Policy Lookup by Username (Email)"
          description="Uses GET /api/policies/search?username=... — try eidac@hotmail.com or harryh@optonline.net for multi-policy results."
        />
        <div className="p-4">
          <form onSubmit={handleUsernameSearch} className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[260px] flex-1">
              <UserSearch className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={usernameQuery}
                onChange={(e) => setUsernameQuery(e.target.value)}
                placeholder={searchBy === "email" ? "e.g. eidac@hotmail.com" : "e.g. Lura Lucca"}
                className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </div>
            <select
              value={searchBy}
              onChange={(e) => setSearchBy(e.target.value as "email" | "firstName")}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
            >
              <option value="email">Email (Username)</option>
              <option value="firstName">First Name</option>
            </select>
            <Button type="submit" loading={lookupResult.loading}>
              <Search className="h-4 w-4" />
              Find Policies
            </Button>
            {lookupResult.searched && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setUsernameQuery("");
                  setLookupResult({ searched: false, loading: false, error: null, profile: null, policies: [] });
                }}
              >
                Clear
              </Button>
            )}
          </form>

          {lookupResult.loading && <LoadingState label="Searching user policies..." />}
          {lookupResult.error && (
            <div className="mt-4">
              <ErrorBanner message={lookupResult.error} />
            </div>
          )}
          {lookupResult.profile && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{lookupResult.profile.firstName}</p>
                  <p className="font-mono text-xs text-slate-600">
                    {lookupResult.profile.email} · {lookupResult.policies.length} polic{lookupResult.policies.length === 1 ? "y" : "ies"} found
                  </p>
                </div>
                <Link
                  to={`/customers/${lookupResult.profile._id}`}
                  className="text-xs font-medium text-brand-600 hover:underline"
                >
                  Open full customer profile →
                </Link>
              </div>
              {lookupResult.policies.length === 0 ? (
                <p className="text-xs text-slate-600">This user exists but has no policies on file.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Policy #</th>
                        <th className="px-3 py-2">Carrier</th>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2">Account</th>
                        <th className="px-3 py-2">Start</th>
                        <th className="px-3 py-2">End</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lookupResult.policies.map((p) => (
                        <tr key={p._id}>
                          <td className="px-3 py-2 font-mono font-medium text-brand-600">
                            <Link to={`/policies/${p._id}`} className="hover:underline">
                              {p.policyNumber}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-slate-700">{p.carrier || "—"}</td>
                          <td className="px-3 py-2 text-slate-700">{p.category || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{p.accountName || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{p.startDate || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{p.endDate || "—"}</td>
                          <td className="px-3 py-2">
                            <Badge status={p.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Filter bar for full register */}
      <Card className="mb-4 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQ(qInput.trim());
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <input
            type="text"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Filter by policy #, customer, or email..."
            className="min-w-[210px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
          />
          <select
            value={carrierId}
            onChange={(e) => {
              setPage(1);
              setCarrierId(e.target.value);
            }}
            className="max-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Carriers</option>
            {(filterOptions?.carriers || []).map((c: { _id: string; company_name: string }) => (
              <option key={c._id} value={c._id}>
                {c.company_name}
              </option>
            ))}
          </select>
          <select
            value={categoryId}
            onChange={(e) => {
              setPage(1);
              setCategoryId(e.target.value);
            }}
            className="max-w-[180px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Categories</option>
            {(filterOptions?.categories || []).map((c: { _id: string; category_name: string }) => (
              <option key={c._id} value={c._id}>
                {c.category_name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="expiring30">Expiring ≤ 30d</option>
            <option value="expiring60">Expiring ≤ 60d</option>
            <option value="expired">Expired</option>
            <option value="missing">Missing End Date</option>
          </select>
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(":");
              setSortBy(sb);
              setSortDir(sd as "asc" | "desc");
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="policyEndDate:desc">End Date (Newest)</option>
            <option value="policyEndDate:asc">End Date (Oldest)</option>
            <option value="premiumAmount:desc">Premium (High–Low)</option>
            <option value="premiumAmount:asc">Premium (Low–High)</option>
            <option value="policyNumber:asc">Policy # (A–Z)</option>
          </select>
          <div className="flex items-center gap-1.5">
            <label htmlFor="policy-start-date" className="text-xs text-slate-500">From</label>
            <input
              id="policy-start-date"
              type="date"
              value={startDate}
              onChange={(e) => {
                setPage(1);
                setStartDate(e.target.value);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-brand-600"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor="policy-end-date" className="text-xs text-slate-500">To</label>
            <input
              id="policy-end-date"
              type="date"
              value={endDate}
              onChange={(e) => {
                setPage(1);
                setEndDate(e.target.value);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-brand-600"
            />
          </div>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
          {(q || carrierId !== "all" || categoryId !== "all" || status !== "all" || startDate || endDate) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setQInput("");
                setQ("");
                setCarrierId("all");
                setCategoryId("all");
                setStatus("all");
                setStartDate("");
                setEndDate("");
                setPage(1);
              }}
            >
              Reset
            </Button>
          )}
        </form>
      </Card>

      <Card>
        {isLoading ? (
          <LoadingState label="Loading policies..." />
        ) : error ? (
          <div className="p-4">
            <ErrorBanner message={getApiErrorMessage(error)} />
          </div>
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon={<FileText className="h-5 w-5" />} title="No policies match your filters" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Policy #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Carrier</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Start</th>
                    <th className="px-4 py-3">End</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Premium</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <Link to={`/policies/${p._id}`} className="font-mono text-xs font-medium text-brand-600 hover:underline">
                          {p.policyNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-900">{p.user?.firstName || "—"}</div>
                        <div className="font-mono text-[11px] text-slate-500">{p.user?.email || ""}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{p.carrier || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">{p.category || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{p.startDate || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{p.endDate || "—"}</td>
                      <td className="px-4 py-3">
                        <Badge status={p.status} />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-800">
                        {formatCurrency(p.premiumAmount)}
                      </td>
                    </tr>
                  ))}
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
