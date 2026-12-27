import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { api, getApiErrorMessage } from "@/services/api";
import type { AuditLogRecord, Pagination } from "@/types";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  PaginationBar,
} from "@/components/ui/Primitives";
import { formatDateTime } from "@/utils/format";

export function AuditLogsPage() {
  const [action, setAction] = useState("all");
  const [outcome, setOutcome] = useState("all");
  const [actor, setActor] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ["audit-logs", action, outcome, actor, page],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: AuditLogRecord[];
        availableActions: string[];
        pagination: Pagination;
      }>("/audit-logs", {
        params: {
          action,
          outcome,
          actor: actor || undefined,
          page,
          limit: 25,
        },
      });
      return res.data;
    },
  });

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        subtitle="Immutable record of authentication, imports, searches, exports, scheduled messages, and system events."
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={actor}
            onChange={(e) => {
              setPage(1);
              setActor(e.target.value);
            }}
            placeholder="Filter by actor email..."
            className="min-w-[220px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
          />
          <select
            value={action}
            onChange={(e) => {
              setPage(1);
              setAction(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Actions</option>
            {(data?.availableActions || []).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            value={outcome}
            onChange={(e) => {
              setPage(1);
              setOutcome(e.target.value);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Outcomes</option>
            <option value="success">Success</option>
            <option value="failure">Failure</option>
          </select>
        </div>
      </Card>

      <Card>
        {isLoading ? (
          <LoadingState label="Loading audit logs..." />
        ) : error ? (
          <div className="p-4">
            <ErrorBanner message={getApiErrorMessage(error, "Admin access required to view audit logs")} />
          </div>
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="No audit events found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Resource</th>
                    <th className="px-4 py-3">Outcome</th>
                    <th className="px-4 py-3">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatDateTime(log.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-slate-800">{log.actorEmail}</div>
                        <div className="text-[10px] text-slate-400">{log.actorRole}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">{log.action}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {log.resource || "—"}
                        {log.resourceId && <span className="ml-1 font-mono text-[10px] text-slate-400">({log.resourceId})</span>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge status={log.outcome} />
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 font-mono text-[10px] text-slate-500">
                        {JSON.stringify(log.metadata || {})}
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
