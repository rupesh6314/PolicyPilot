import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Mail, Phone, MapPin, Calendar } from "lucide-react";
import { api, getApiErrorMessage } from "@/services/api";
import type { CustomerRecord, PolicyRecord } from "@/types";
import { Badge, Card, CardHeader, EmptyState, ErrorBanner, LoadingState, PageHeader } from "@/components/ui/Primitives";
import { formatCurrency, formatPhone } from "@/utils/format";

export function CustomerDetailPage() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["customer", id],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: { user: CustomerRecord; policies: PolicyRecord[] } }>(
        `/users/${id}`
      );
      return res.data.data;
    },
  });

  if (isLoading) return <LoadingState label="Loading customer profile..." />;
  if (error || !data) return <ErrorBanner message={getApiErrorMessage(error, "Customer not found")} />;

  const { user, policies } = data;
  const totalPremium = policies.reduce((sum, p) => sum + (p.premiumAmount || 0), 0);

  return (
    <div>
      <Link to="/customers" className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Customers
      </Link>

      <PageHeader
        title={user.firstName}
        subtitle={`Customer profile · ${policies.length} associated polic${policies.length === 1 ? "y" : "ies"}`}
        action={<Badge status="Active" label={user.userType || "Customer"} />}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Profile Information" />
          <div className="space-y-3 p-5 text-sm">
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 h-4 w-4 text-slate-400" />
              <div>
                <p className="text-xs text-slate-500">Email (Username Identifier)</p>
                <p className="font-mono text-xs text-slate-900">{user.email}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Phone className="mt-0.5 h-4 w-4 text-slate-400" />
              <div>
                <p className="text-xs text-slate-500">Phone</p>
                <p className="text-slate-800">{formatPhone(user.phoneNumber)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 text-slate-400" />
              <div>
                <p className="text-xs text-slate-500">Address</p>
                <p className="text-slate-800">
                  {[user.address, user.city, user.state, user.zipCode].filter(Boolean).join(", ") || "—"}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Calendar className="mt-0.5 h-4 w-4 text-slate-400" />
              <div>
                <p className="text-xs text-slate-500">Date of Birth / Gender</p>
                <p className="text-slate-800">
                  {user.dob ? user.dob.slice(0, 10) : "—"} · {user.gender || "Unspecified"}
                </p>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-500">Total Policy Premium</p>
              <p className="mt-0.5 text-lg font-semibold text-slate-900">{formatCurrency(totalPremium)}</p>
            </div>
            {(user.accountIds || []).length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <p className="mb-1.5 text-xs text-slate-500">Linked Accounts</p>
                <div className="space-y-1.5">
                  {user.accountIds!.map((acc) => (
                    <div key={acc._id} className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                      <span className="font-medium">{acc.accountName}</span>
                      {acc.accountType && <span className="ml-1.5 text-slate-400">({acc.accountType})</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Associated Policies" description="All policies linked to this customer email" />
          {policies.length === 0 ? (
            <EmptyState title="No policies associated with this user" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Policy #</th>
                    <th className="px-4 py-2.5">Carrier</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Term</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Premium</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {policies.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <Link to={`/policies/${p._id}`} className="font-mono text-xs font-medium text-brand-600 hover:underline">
                          {p.policyNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{p.carrier || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">{p.category || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {p.startDate || "—"} → {p.endDate || "—"}
                      </td>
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
          )}
        </Card>
      </div>
    </div>
  );
}
