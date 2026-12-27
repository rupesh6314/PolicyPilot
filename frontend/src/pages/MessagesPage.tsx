import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Send, RotateCcw, XCircle, MessageSquare } from "lucide-react";
import { api, getApiErrorMessage } from "@/services/api";
import type { ExecutedMessageRecord, Pagination, ScheduledJobRecord } from "@/types";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatCard,
} from "@/components/ui/Primitives";
import { formatDateTime } from "@/utils/format";

const TIMEZONES = ["Asia/Kolkata", "UTC", "America/New_York", "America/Chicago", "America/Los_Angeles", "Europe/London"];

function getTomorrowYMD() {
  const d = new Date(Date.now() + 86400000);
  return d.toISOString().slice(0, 10);
}

export function MessagesPage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [day, setDay] = useState(getTomorrowYMD());
  const [time, setTime] = useState("10:30");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: scheduled, isLoading: schedLoading } = useQuery({
    queryKey: ["scheduled-jobs", statusFilter],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: ScheduledJobRecord[];
        statusSummary: Record<string, number>;
        pagination: Pagination;
      }>("/messages/scheduled", { params: { status: statusFilter, limit: 50 } });
      return res.data;
    },
    refetchInterval: 5000,
  });

  const { data: messages, isLoading: msgsLoading } = useQuery({
    queryKey: ["executed-messages"],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: ExecutedMessageRecord[]; pagination: Pagination }>(
        "/messages",
        { params: { limit: 30 } }
      );
      return res.data;
    },
    refetchInterval: 5000,
  });

  const scheduleMutation = useMutation({
    mutationFn: async () => {
      return api.post("/messages/schedule", { message: message.trim(), day, time, timezone });
    },
    onSuccess: () => {
      setMessage("");
      setFormError(null);
      setFormSuccess("Message scheduled! It is stored in scheduled_jobs and will be inserted into messages at the exact target time.");
      queryClient.invalidateQueries({ queryKey: ["scheduled-jobs"] });
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(getApiErrorMessage(err, "Failed to schedule message"));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => api.patch(`/messages/scheduled/${id}/cancel`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["scheduled-jobs"] }),
    onError: (err) => setFormError(getApiErrorMessage(err)),
  });

  const retryMutation = useMutation({
    mutationFn: async (id: string) => api.post(`/messages/scheduled/${id}/retry`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["scheduled-jobs"] }),
    onError: (err) => setFormError(getApiErrorMessage(err)),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!message.trim()) {
      setFormError("Please enter a message to schedule.");
      return;
    }
    if (!day || !time) {
      setFormError("Please select both date and time.");
      return;
    }
    scheduleMutation.mutate();
  }

  const summary = scheduled?.statusSummary || { Pending: 0, Processing: 0, Completed: 0, Failed: 0, Cancelled: 0 };

  return (
    <div>
      <PageHeader
        title="Scheduled Messages"
        subtitle="Durable future message scheduling persisted in MongoDB with startup recovery and duplicate prevention."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending" value={summary.Pending || 0} icon={<Clock className="h-4 w-4" />} tone="amber" />
        <StatCard label="Completed" value={summary.Completed || 0} icon={<MessageSquare className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Failed" value={summary.Failed || 0} icon={<XCircle className="h-4 w-4" />} tone="rose" />
        <StatCard label="Cancelled" value={summary.Cancelled || 0} icon={<XCircle className="h-4 w-4" />} tone="slate" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Schedule Form */}
        <Card>
          <CardHeader title="Schedule a Message" description="Executes reliably even after server restarts" />
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            {formError && <ErrorBanner message={formError} />}
            {formSuccess && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                {formSuccess}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Message</label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Your insurance policy is expiring soon."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Date</label>
                <input
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Time (24h)</label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <Button type="submit" loading={scheduleMutation.isPending} className="w-full">
              <Send className="h-4 w-4" />
              Schedule Message
            </Button>
          </form>
        </Card>

        {/* Scheduled Jobs Queue */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Scheduled Jobs Queue"
            description="Auto-refreshes every 5 seconds"
            action={
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Completed">Completed</option>
                <option value="Failed">Failed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            }
          />
          {schedLoading ? (
            <LoadingState label="Loading scheduled jobs..." />
          ) : !scheduled || scheduled.data.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-5 w-5" />}
              title="No scheduled messages"
              description="Submit the form to schedule a future MongoDB message insertion."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Message</th>
                    <th className="px-4 py-2.5">Scheduled For</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scheduled.data.map((job) => (
                    <tr key={job._id} className="hover:bg-slate-50">
                      <td className="max-w-xs px-4 py-3 text-slate-800">
                        <p className="truncate font-medium">{job.message}</p>
                        {job.lastError && <p className="mt-0.5 text-[11px] text-rose-600">{job.lastError}</p>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        <div>
                          {job.scheduledDay} {job.scheduledTime}
                        </div>
                        <div className="text-[11px] text-slate-400">{job.timezone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge status={job.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {job.status === "Pending" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => cancelMutation.mutate(job._id)}
                            className="text-rose-600 hover:bg-rose-50"
                          >
                            Cancel
                          </Button>
                        )}
                        {["Failed", "Cancelled"].includes(job.status) && (
                          <Button variant="ghost" size="sm" onClick={() => retryMutation.mutate(job._id)}>
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Executed Messages Collection */}
      <Card className="mt-6">
        <CardHeader
          title="Inserted Messages (messages collection)"
          description="Actual documents inserted only when each scheduled job reaches its target timestamp"
        />
        {msgsLoading ? (
          <LoadingState label="Loading inserted messages..." />
        ) : !messages || messages.data.length === 0 ? (
          <EmptyState title="No messages have executed yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Message Content</th>
                  <th className="px-4 py-2.5">Timezone</th>
                  <th className="px-4 py-2.5">Scheduled For</th>
                  <th className="px-4 py-2.5">Inserted At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {messages.data.map((m) => (
                  <tr key={m._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{m.content}</td>
                    <td className="px-4 py-3 text-slate-600">{m.timezone}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDateTime(m.scheduledFor)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDateTime(m.insertedAt)}</td>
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
