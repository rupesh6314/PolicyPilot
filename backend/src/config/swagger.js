const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "PolicyPilot API",
    version: "1.0.0",
    description:
      "Full-Stack Insurance Policy Management & Operations Platform API. Covers Worker Thread CSV/XLSX import, policy search by email/username, MongoDB aggregation, real-time CPU monitoring with PM2 restart policy, durable scheduled message execution, auth/RBAC, CSV exports, and audit logging.",
  },
  servers: [{ url: "/api", description: "API Base URL" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Authenticate Admin or Operator account",
        security: [],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: { 200: { description: "JWT token + user profile" }, 401: { description: "Invalid credentials" } },
      },
    },
    "/auth/me": {
      get: { tags: ["Auth"], summary: "Current user profile", responses: { 200: { description: "User object" } } },
    },
    "/auth/logout": {
      post: { tags: ["Auth"], summary: "Audit logout event", responses: { 200: { description: "Logged out" } } },
    },
    "/auth/sse-token": {
      post: { tags: ["Auth"], summary: "Issue short-lived SSE stream token", responses: { 200: { description: "Short-lived token" } } },
    },
    "/auth/users": {
      get: { tags: ["Auth"], summary: "List platform Admin/Operator accounts (Admin only)", responses: { 200: { description: "Platform accounts" } } },
      post: {
        tags: ["Auth"],
        summary: "Create platform Admin/Operator account (Admin only)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email", "password", "role"],
                properties: {
                  name: { type: "string" },
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                  role: { type: "string", enum: ["Admin", "Operator"] },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Account created" }, 409: { description: "Email already exists" } },
      },
    },
    "/auth/users/{id}": {
      patch: {
        tags: ["Auth"],
        summary: "Update platform account role, status, name, or password (Admin only)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Account updated" } },
      },
    },
    "/import/mapping/default": {
      get: { tags: ["Import (Task 1.2)"], summary: "Get default CSV-to-DB field mapping definitions", responses: { 200: { description: "Default field definitions" } } },
    },
    "/import/preview": {
      post: {
        tags: ["Import (Task 1.2)"],
        summary: "Preview spreadsheet headers, sample rows, and auto-detected column mapping (Admin only)",
        requestBody: {
          required: true,
          content: { "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string", format: "binary" } } } } },
        },
        responses: { 200: { description: "Preview metadata" } },
      },
    },
    "/import": {
      post: {
        tags: ["Import (Task 1.2)"],
        summary: "Upload CSV/XLSX and process into MongoDB using Worker Threads (Admin only)",
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: {
                  file: { type: "string", format: "binary" },
                  columnMapping: { type: "string", description: "Optional JSON mapping object" },
                },
              },
            },
          },
        },
        responses: { 202: { description: "Import job created and processing in Worker Thread" } },
      },
    },
    "/import/jobs": {
      get: { tags: ["Import (Task 1.2)"], summary: "List import job history", responses: { 200: { description: "Paginated jobs" } } },
    },
    "/import/jobs/export": {
      get: { tags: ["Import (Task 1.2)"], summary: "Export import job summaries as CSV (Admin only)", responses: { 200: { description: "text/csv download" } } },
    },
    "/import/jobs/{id}": {
      get: {
        tags: ["Import (Task 1.2)"],
        summary: "Get import job summary and error report",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Job details" } },
      },
    },
    "/import/jobs/{id}/progress": {
      get: {
        tags: ["Import (Task 1.2)"],
        summary: "Live Server-Sent Events (SSE) progress stream for import job",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "text/event-stream" } },
      },
    },
    "/policies/search": {
      get: {
        tags: ["Policies (Task 1.3 & 1.4)"],
        summary: "Find policies by username (email identifier) or optional firstName",
        parameters: [
          { name: "username", in: "query", required: true, schema: { type: "string" } },
          { name: "searchBy", in: "query", schema: { type: "string", enum: ["email", "firstName"] } },
        ],
        responses: { 200: { description: "User profile and policies" }, 404: { description: "User not found" } },
      },
    },
    "/policies/aggregate/users": {
      get: {
        tags: ["Policies (Task 1.3 & 1.4)"],
        summary: "Aggregated policy information per user via MongoDB Aggregation Pipeline",
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "minPolicies", in: "query", schema: { type: "integer" } },
          { name: "sortBy", in: "query", schema: { type: "string", enum: ["totalPolicies", "user"] } },
          { name: "sortDir", in: "query", schema: { type: "string", enum: ["asc", "desc"] } },
          { name: "page", in: "query", schema: { type: "integer" } },
          { name: "limit", in: "query", schema: { type: "integer" } },
        ],
        responses: { 200: { description: "Aggregated user policy records" } },
      },
    },
    "/policies/aggregate/users/export": {
      get: { tags: ["Policies (Task 1.3 & 1.4)"], summary: "Export user-wise policy aggregation report as CSV (Admin only)", responses: { 200: { description: "text/csv download" } } },
    },
    "/policies/analytics/summary": {
      get: { tags: ["Policies (Task 1.3 & 1.4)"], summary: "Dashboard KPIs, expiry breakdown, and distributions", responses: { 200: { description: "Analytics summary" } } },
    },
    "/policies/filters/options": {
      get: { tags: ["Policies (Task 1.3 & 1.4)"], summary: "Distinct carriers, categories, agents, and states for filter dropdowns", responses: { 200: { description: "Filter option lists" } } },
    },
    "/policies/export": {
      get: { tags: ["Policies (Task 1.3 & 1.4)"], summary: "Export filtered policies as CSV (Admin only)", responses: { 200: { description: "text/csv download" } } },
    },
    "/policies": {
      get: { tags: ["Policies (Task 1.3 & 1.4)"], summary: "Paginated and filtered policy listing", responses: { 200: { description: "Policy list" } } },
    },
    "/policies/{id}": {
      get: {
        tags: ["Policies (Task 1.3 & 1.4)"],
        summary: "Get single policy details",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Policy detail" } },
      },
    },
    "/users/export": {
      get: { tags: ["Users"], summary: "Export customers as CSV (Admin only)", responses: { 200: { description: "text/csv download" } } },
    },
    "/users": {
      get: { tags: ["Users"], summary: "Paginated customer listing with policy counts", responses: { 200: { description: "User list" } } },
    },
    "/users/{id}": {
      get: {
        tags: ["Users"],
        summary: "Customer profile and associated policies",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Customer detail" } },
      },
    },
    "/system/health": {
      get: { tags: ["System Monitoring (Task 2.1)"], summary: "Public health check", security: [], responses: { 200: { description: "Healthy" } } },
    },
    "/system/metrics": {
      get: { tags: ["System Monitoring (Task 2.1)"], summary: "Real-time CPU metrics, threshold, memory, and history", responses: { 200: { description: "CPU metrics" } } },
    },
    "/system/metrics/stream": {
      get: { tags: ["System Monitoring (Task 2.1)"], summary: "Live SSE stream of CPU metrics", responses: { 200: { description: "text/event-stream" } } },
    },
    "/system/restarts": {
      get: { tags: ["System Monitoring (Task 2.1)"], summary: "Restart trigger event history", responses: { 200: { description: "Restart history" } } },
    },
    "/messages/schedule": {
      post: {
        tags: ["Scheduled Messages (Task 2.2)"],
        summary: "Schedule a message for future insertion into MongoDB",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["message", "day", "time"],
                properties: {
                  message: { type: "string" },
                  day: { type: "string", example: "2026-12-25" },
                  time: { type: "string", example: "10:30" },
                  timezone: { type: "string", example: "Asia/Kolkata" },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Scheduled job persisted" }, 400: { description: "Invalid input or past timestamp" } },
      },
    },
    "/messages/scheduled": {
      get: { tags: ["Scheduled Messages (Task 2.2)"], summary: "List scheduled jobs", responses: { 200: { description: "Scheduled jobs" } } },
    },
    "/messages": {
      get: { tags: ["Scheduled Messages (Task 2.2)"], summary: "List executed messages inserted into MongoDB", responses: { 200: { description: "Inserted messages" } } },
    },
    "/messages/scheduled/{id}/cancel": {
      patch: {
        tags: ["Scheduled Messages (Task 2.2)"],
        summary: "Cancel a Pending scheduled job",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Cancelled" } },
      },
    },
    "/messages/scheduled/{id}/retry": {
      post: {
        tags: ["Scheduled Messages (Task 2.2)"],
        summary: "Retry a Failed or Cancelled scheduled job",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Queued for retry" } },
      },
    },
    "/audit-logs": {
      get: { tags: ["Audit"], summary: "Paginated audit logs (Admin only)", responses: { 200: { description: "Audit log list" } } },
    },
  },
};

module.exports = { openApiSpec };
