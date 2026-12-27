import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Shield, Server, Clock, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, getApiErrorMessage } from "@/services/api";
import { Badge, Button, Card, CardHeader, ErrorBanner, LoadingState, PageHeader } from "@/components/ui/Primitives";
import { formatDateTime } from "@/utils/format";

interface PlatformAccount {
  _id: string;
  name: string;
  email: string;
  role: "Admin" | "Operator";
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"Admin" | "Operator">("Operator");
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const { data: health } = useQuery({
    queryKey: ["system-health"],
    queryFn: async () => (await api.get("/system/health")).data,
  });

  const { data: accounts, isLoading: accountsLoading } = useQuery({
    queryKey: ["auth-users"],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: PlatformAccount[] }>("/auth/users");
      return res.data.data;
    },
    enabled: isAdmin,
  });

  const createMutation = useMutation({
    mutationFn: async () => api.post("/auth/users", { name: name.trim(), email: email.trim(), password, role }),
    onSuccess: () => {
      setName("");
      setEmail("");
      setPassword("");
      setRole("Operator");
      setFormError(null);
      setFormSuccess("Platform account created successfully.");
      queryClient.invalidateQueries({ queryKey: ["auth-users"] });
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(getApiErrorMessage(err, "Failed to create account"));
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { role?: "Admin" | "Operator"; isActive?: boolean } }) =>
      api.patch(`/auth/users/${id}`, patch),
    onSuccess: () => {
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["auth-users"] });
    },
    onError: (err) => {
      setFormError(getApiErrorMessage(err, "Failed to update account"));
    },
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    createMutation.mutate();
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Account details, role permissions, platform user management, and system configuration." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Account Profile" />
          <div className="space-y-3 p-5 text-sm">
            <div>
              <p className="text-xs text-slate-500">Full Name</p>
              <p className="font-medium text-slate-900">{user?.name}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Email</p>
              <p className="font-mono text-xs text-slate-800">{user?.email}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Assigned Role</p>
              <div className="mt-1">
                <Badge status="healthy" label={user?.role} />
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Role-Based Permissions" />
          <div className="space-y-2.5 p-5 text-xs text-slate-700">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-brand-600" />
              <span>
                <strong>Admin:</strong> Full access including CSV/XLSX import, CSV exports, audit logs, user management, and monitoring.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-slate-400" />
              <span>
                <strong>Operator:</strong> Search policies, view customers/analytics, schedule messages, and inspect import history.
              </span>
            </div>
          </div>
        </Card>

        {isAdmin && (
          <Card className="lg:col-span-2">
            <CardHeader
              title="Platform User Management"
              description="Manage Admin and Operator login accounts (stored in auth_users, separate from imported customers)"
            />
            <div className="space-y-5 p-5">
              {formError && <ErrorBanner message={formError} />}
              {formSuccess && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {formSuccess}
                </div>
              )}

              <form onSubmit={handleCreate} className="grid gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-5">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@policypilot.local"
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Temp password (8+ chars)"
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as "Admin" | "Operator")}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"
                >
                  <option value="Operator">Operator</option>
                  <option value="Admin">Admin</option>
                </select>
                <Button type="submit" size="sm" loading={createMutation.isPending}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Add User
                </Button>
              </form>

              {accountsLoading ? (
                <LoadingState label="Loading platform accounts..." />
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Name</th>
                        <th className="px-4 py-2.5">Email</th>
                        <th className="px-4 py-2.5">Role</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Last Login</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {(accounts || []).map((acc) => {
                        const isSelf = acc._id === user?.id;
                        return (
                          <tr key={acc._id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              <span className="inline-flex items-center gap-1.5">
                                <Users className="h-3.5 w-3.5 text-slate-400" />
                                {acc.name}
                                {isSelf && <span className="text-[10px] text-slate-400">(you)</span>}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600">{acc.email}</td>
                            <td className="px-4 py-2.5">
                              <select
                                disabled={isSelf || updateMutation.isPending}
                                value={acc.role}
                                onChange={(e) =>
                                  updateMutation.mutate({
                                    id: acc._id,
                                    patch: { role: e.target.value as "Admin" | "Operator" },
                                  })
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                              >
                                <option value="Operator">Operator</option>
                                <option value="Admin">Admin</option>
                              </select>
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge status={acc.isActive ? "Active" : "Cancelled"} label={acc.isActive ? "Active" : "Disabled"} />
                            </td>
                            <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                              {formatDateTime(acc.lastLoginAt)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={isSelf || updateMutation.isPending}
                                onClick={() =>
                                  updateMutation.mutate({
                                    id: acc._id,
                                    patch: { isActive: !acc.isActive },
                                  })
                                }
                                className={acc.isActive ? "text-rose-600 hover:bg-rose-50" : "text-emerald-700 hover:bg-emerald-50"}
                              >
                                {acc.isActive ? "Disable" : "Activate"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Card>
        )}

        <Card className="lg:col-span-2">
          <CardHeader title="Runtime System Configuration" description="Read-only snapshot from GET /api/system/health" />
          <div className="grid gap-4 p-5 text-xs sm:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800">
                <Server className="h-3.5 w-3.5" /> Database
              </div>
              <p>Status: <strong>{health?.database?.connected ? "Connected" : "Disconnected"}</strong></p>
              <p>Name: <code className="font-mono">{health?.database?.name || "—"}</code></p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800">
                <Server className="h-3.5 w-3.5" /> CPU Monitor (Task 2.1)
              </div>
              <p>Mode: <strong>{health?.cpuMonitor?.mode || "system"}</strong></p>
              <p>Threshold: <strong>{health?.cpuMonitor?.threshold ?? 70}%</strong></p>
              <p>PM2 Managed: <strong>{health?.cpuMonitor?.pm2Managed ? "Yes" : "No (Standalone)"}</strong></p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800">
                <Clock className="h-3.5 w-3.5" /> Scheduler (Task 2.2)
              </div>
              <p>Enabled: <strong>{health?.scheduler?.enabled ? "Yes" : "No"}</strong></p>
              <p>Default TZ: <code className="font-mono">{health?.scheduler?.defaultTimezone || "Asia/Kolkata"}</code></p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
