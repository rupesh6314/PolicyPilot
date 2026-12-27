export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "Admin" | "Operator";
  lastLoginAt?: string | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CustomerRecord {
  _id: string;
  firstName: string;
  email: string;
  phoneNumber: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  dob: string | null;
  gender: string | null;
  userType: string | null;
  policyCount?: number;
  totalPremium?: number;
  accounts?: { _id: string; accountName: string; accountType: string | null }[];
  accountIds?: { _id: string; accountName: string; accountType: string | null }[];
}

export interface PolicyRecord {
  _id: string;
  policyNumber: string;
  carrier: string | null;
  category: string | null;
  accountName: string | null;
  accountType: string | null;
  agentName: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  premiumAmount: number | null;
  policyType: string | null;
  policyMode: number | null;
  producer?: string | null;
  csr?: string | null;
  originalApplicantName?: string | null;
  originalAccountName?: string | null;
  user?: {
    _id: string;
    firstName: string;
    email: string;
    state: string | null;
  } | null;
}

export interface ImportJobRecord {
  _id: string;
  jobId: string;
  filename: string;
  fileSize: number;
  fileExtension: string;
  totalRecords: number;
  processedRecords: number;
  successfulRecords: number;
  failedRecords: number;
  duplicateRecords: number;
  status: "Pending" | "Processing" | "Completed" | "Partially Completed" | "Failed";
  columnMapping?: Record<string, string>;
  entityCounts?: {
    agents: number;
    users: number;
    userAccounts: number;
    categories: number;
    carriers: number;
    policies: number;
  };
  errors?: { row: number; policyNumber: string | null; email: string | null; field: string | null; message: string }[];
  totalErrors?: number;
  failureReason?: string | null;
  uploadedByEmail?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  durationMs?: number | null;
  createdAt: string;
}

export interface AggregatedUserRow {
  userId: string;
  user: string;
  email: string;
  state: string | null;
  userType: string | null;
  totalPolicies: number;
  totalPremium: number;
  policies: {
    policyId: string;
    policyNumber: string;
    carrier: string;
    category: string;
    startDate: string | null;
    endDate: string | null;
    premiumAmount: number | null;
    policyType: string | null;
  }[];
}

export interface AnalyticsSummary {
  kpis: {
    totalUsers: number;
    totalPolicies: number;
    totalCarriers: number;
    totalCategories: number;
    totalAgents: number;
    multiPolicyUsers: number;
    totalPremium: number;
  };
  expiry: {
    active: number;
    expired: number;
    expiring30Days: number;
    expiring60Days: number;
    missingEndDate: number;
    dateRange: {
      minStartDate: string | null;
      maxStartDate: string | null;
      minEndDate: string | null;
      maxEndDate: string | null;
    };
  };
  distributions: {
    carriers: { carrierId: string; name: string; count: number; totalPremium: number }[];
    categories: { categoryId: string; name: string; count: number; totalPremium: number }[];
    agents: { name: string; count: number; totalPremium: number }[];
  };
  recentImports: ImportJobRecord[];
}

export interface CpuSample {
  cpuUsage: number;
  systemCpuUsage: number;
  processCpuUsage: number;
  processCpuSingleCore: number;
  metricMode: "system" | "process";
  threshold: number;
  cores: number;
  memoryRssMb: number;
  heapUsedMb: number;
  uptimeSeconds: number;
  serverStatus: string;
  pm2Managed: boolean;
  lastCheckedAt: string;
  warning: boolean;
  breached: boolean;
}

export interface SystemMetricsResponse extends CpuSample {
  cooldownMs: number;
  lastRestartAt: string | null;
  history: CpuSample[];
  lastRecordedRestart: SystemRestartEvent | null;
}

export interface SystemRestartEvent {
  _id: string;
  metricType: string;
  cpuUsage: number;
  processCpuUsage: number;
  threshold: number;
  status: string;
  pm2Managed: boolean;
  pmId: string | null;
  pid: number | null;
  reason: string | null;
  triggeredAt: string;
}

export interface ScheduledJobRecord {
  _id: string;
  message: string;
  scheduledDay: string;
  scheduledTime: string;
  timezone: string;
  executeAt: string;
  status: "Pending" | "Processing" | "Completed" | "Failed" | "Cancelled";
  attempts: number;
  lastError: string | null;
  executedAt: string | null;
  cancelledAt: string | null;
  createdByEmail: string | null;
  createdAt: string;
}

export interface ExecutedMessageRecord {
  _id: string;
  content: string;
  scheduledJobId?: {
    _id: string;
    scheduledDay: string;
    scheduledTime: string;
    timezone: string;
    status: string;
  } | null;
  scheduledFor: string | null;
  timezone: string;
  insertedAt: string;
  createdByEmail: string | null;
}

export interface AuditLogRecord {
  _id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resource: string | null;
  resourceId: string | null;
  outcome: "success" | "failure";
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}
