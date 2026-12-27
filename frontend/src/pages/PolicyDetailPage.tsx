import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { api, getApiErrorMessage } from "@/services/api";
import type { PolicyRecord } from "@/types";
import { Badge, Card, CardHeader, ErrorBanner, LoadingState, PageHeader } from "@/components/ui/Primitives";
import { formatCurrency } from "@/utils/format";

export function PolicyDetailPage() {
  const { id } = useParams();
  const { data: policy, isLoading, error } = useQuery({
    queryKey: ["policy", id],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: PolicyRecord }>(`/policies/${id}`);
      return res.data.data;
    },
  });

  if (isLoading) return <LoadingState label="Loading policy details..." />;
  if (error || !policy) return <ErrorBanner message={getApiErrorMessage(error, "Policy not found")} />;

  const fields = [
    ["Policy Number", policy.policyNumber],
    ["Carrier (Company)", policy.carrier || "—"],
    ["Category (LOB)", policy.category || "—"],
    ["Account Name", policy.accountName || "—"],
    ["Account Type", policy.accountType || "—"],
    ["Agent", policy.agentName || "—"],
    ["Producer", policy.producer || "—"],
    ["CSR", policy.csr || "—"],
    ["Policy Start Date", policy.startDate || "—"],
    ["Policy End Date", policy.endDate || "—"],
    ["Policy Type", policy.policyType || "—"],
    ["Policy Mode", policy.policyMode ? `${policy.policyMode} months` : "—"],
    ["Premium Amount", formatCurrency(policy.premiumAmount)],
    ["Original Row Applicant", policy.originalApplicantName || "—"],
  ];

  return (
    <div>
      <Link to="/policies" className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Policies
      </Link>

      <PageHeader
        title={`Policy ${policy.policyNumber}`}
        subtitle={`${policy.carrier || "Unknown Carrier"} · ${policy.category || "Uncategorized"}`}
        action={<Badge status={policy.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Policy Details" description="Normalized document with populated MongoDB references" />
          <dl className="grid gap-4 p-5 sm:grid-cols-2">
            {fields.map(([label, val]) => (
              <div key={label} className="border-b border-slate-100 pb-2.5">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{val}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <CardHeader title="Policyholder" />
          <div className="p-5 text-sm">
            {policy.user ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500">Primary Customer (Deduplicated Email)</p>
                  <p className="font-semibold text-slate-900">{policy.user.firstName}</p>
                  <p className="font-mono text-xs text-slate-600">{policy.user.email}</p>
                </div>
                {policy.user.state && (
                  <div>
                    <p className="text-xs text-slate-500">State</p>
                    <p className="text-slate-800">{policy.user.state}</p>
                  </div>
                )}
                <Link
                  to={`/customers/${policy.user._id}`}
                  className="inline-block text-xs font-medium text-brand-600 hover:underline"
                >
                  View customer profile →
                </Link>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No linked user record.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
