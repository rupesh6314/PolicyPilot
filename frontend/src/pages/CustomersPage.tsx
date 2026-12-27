import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, Download, Users } from "lucide-react";
import { api, downloadAuthenticatedCsv, getApiErrorMessage } from "@/services/api";
import type { CustomerRecord, Pagination } from "@/types";
import { useAuth } from "@/context/AuthContext";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  PaginationBar,
} from "@/components/ui/Primitives";
import { formatCurrency, formatPhone } from "@/utils/format";

export function CustomersPage() {
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [state, setState] = useState("all");
  const [gender, setGender] = useState("all");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const { data: filterOptions } = useQuery({
    queryKey: ["filter-options"],
    queryFn: async () => (await api.get("/policies/filters/options")).data,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["customers", q, state, gender, page],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: CustomerRecord[]; pagination: Pagination }>("/users", {
        params: { q: q || undefined, state, gender, page, limit: 20 },
      });
      return res.data;
    },
  });

  async function handleExport() {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (state !== "all") params.set("state", state);
      if (gender !== "all") params.set("gender", gender);
      await downloadAuthenticatedCsv(`/users/export?${params.toString()}`, "policypilot-customers.csv");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Unique policyholders deduplicated by normalized email (username identifier)."
        action={
          user?.role === "Admin" && (
            <Button variant="secondary" loading={exporting} onClick={handleExport}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          )
        }
      />

      <Card className="mb-4 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQ(searchInput.trim());
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, email, phone, or city..."
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
            />
          </div>

          <select
            value={state}
            onChange={(e) => {
              setPage(1);
              setState(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
          >
            <option value="all">All States</option>
            {(filterOptions?.states || []).map((st: string) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={gender}
            onChange={(e) => {
              setPage(1);
              setGender(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
          >
            <option value="all">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="unspecified">Unspecified</option>
          </select>

          <Button type="submit">Search</Button>
          {(q || state !== "all" || gender !== "all") && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSearchInput("");
                setQ("");
                setState("all");
                setGender("all");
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
          <LoadingState label="Loading customers..." />
        ) : error ? (
          <div className="p-4">
            <ErrorBanner message={getApiErrorMessage(error)} />
          </div>
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No customers found"
            description="Try adjusting your search query or filters."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-5 py-3">Email (Username)</th>
                    <th className="px-5 py-3">Phone</th>
                    <th className="px-5 py-3">Location</th>
                    <th className="px-5 py-3">Gender</th>
                    <th className="px-5 py-3 text-right">Policies</th>
                    <th className="px-5 py-3 text-right">Total Premium</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((customer) => (
                    <tr key={customer._id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{customer.firstName}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">{customer.email}</td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatPhone(customer.phoneNumber)}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {[customer.city, customer.state].filter(Boolean).join(", ") || "—"}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{customer.gender || "—"}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-medium text-slate-800">
                        {customer.policyCount ?? 0}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                        {formatCurrency(customer.totalPremium)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link
                          to={`/customers/${customer._id}`}
                          className="text-xs font-medium text-brand-600 hover:underline"
                        >
                          View Profile
                        </Link>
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
