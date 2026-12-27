import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0";
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case "Completed":
    case "Active":
    case "running":
    case "healthy":
    case "success":
    case "triggered":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Pending":
    case "Processing":
    case "Expiring <= 60d":
    case "warning":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Partially Completed":
    case "Expiring <= 30d":
    case "simulated_not_pm2_managed":
    case "cooldown_skipped":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Failed":
    case "Expired":
    case "failure":
    case "restarting":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Cancelled":
    case "Missing Date":
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}
