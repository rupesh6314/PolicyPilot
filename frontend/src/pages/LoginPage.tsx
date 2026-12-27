import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ShieldCheck, Lock, Mail } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getApiErrorMessage } from "@/services/api";
import { Button, ErrorBanner } from "@/components/ui/Primitives";

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Authentication failed. Please check your credentials."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Left branding panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-navy-900 p-12 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight">PolicyPilot</p>
            <p className="text-xs text-slate-400">Insurance Policy Operations Platform</p>
          </div>
        </div>

        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Centralized policy data, real-time monitoring, and reliable operations.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Import large insurance spreadsheets with Node.js Worker Threads, search policies by email identifier,
            run MongoDB aggregations, monitor CPU thresholds with PM2 restart protection, and schedule durable messages.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4 border-t border-navy-700 pt-6 text-xs text-slate-300">
            <div>
              <p className="font-semibold text-white">Worker Thread Imports</p>
              <p className="mt-1 text-slate-400">Non-blocking chunked bulkWrite with live SSE progress.</p>
            </div>
            <div>
              <p className="font-semibold text-white">MongoDB Aggregation</p>
              <p className="mt-1 text-slate-400">Server-side pipelines for user-wise policy analytics.</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Role-based access control · JWT authentication · Audit-logged operations
        </p>
      </div>

      {/* Right login form */}
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-card">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="text-base font-semibold text-slate-900">PolicyPilot</span>
          </div>

          <h2 className="text-xl font-semibold text-slate-900">Sign in to your account</h2>
          <p className="mt-1 text-sm text-slate-500">Enter your operator or administrator credentials.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && <ErrorBanner message={error} />}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-slate-700">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@policypilot.local"
                  className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                />
              </div>
            </div>

            <Button type="submit" loading={submitting} className="w-full">
              Sign In
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            Accounts are provisioned via <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-600">npm run seed:auth</code>
          </p>
        </div>
      </div>
    </div>
  );
}
