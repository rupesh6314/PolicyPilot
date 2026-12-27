const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const XLSX = require("xlsx");

const TEST_DB_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/policypilot_test";
process.env.MONGODB_URI = TEST_DB_URI;
process.env.NODE_ENV = "test";
process.env.CPU_MONITOR_ENABLED = "false";
process.env.SCHEDULER_ENABLED = "false";

const env = require("../src/config/env");
env.mongodbUri = TEST_DB_URI;
const app = require("../src/app");
const models = require("../src/models");
const { SchedulerService } = require("../src/services/schedulerService");

async function waitForImport(token, jobId) {
  for (let i = 0; i < 40; i++) {
    const res = await request(app)
      .get(`/api/import/jobs/${jobId}`)
      .set("Authorization", `Bearer ${token}`);
    if (["Completed", "Partially Completed", "Failed"].includes(res.body.data?.status)) {
      return res.body.data;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Import job ${jobId} timed out`);
}

describe("PolicyPilot Full API & Scheduler Integration Suite", () => {
  let adminToken;
  let operatorToken;
  let tmpDir;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pp-test-"));
    await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 8000 });
    await mongoose.connection.dropDatabase();

    const adminHash = await bcrypt.hash("AdminPass123!", 10);
    const opHash = await bcrypt.hash("OpPass123!", 10);
    await models.AuthUser.create([
      { name: "Test Admin", email: "admin@test.local", passwordHash: adminHash, role: "Admin" },
      { name: "Test Operator", email: "op@test.local", passwordHash: opHash, role: "Operator" },
    ]);

    const aRes = await request(app).post("/api/auth/login").send({ email: "admin@test.local", password: "AdminPass123!" });
    adminToken = aRes.body.token;
    const oRes = await request(app).post("/api/auth/login").send({ email: "op@test.local", password: "OpPass123!" });
    operatorToken = oRes.body.token;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces authentication and RBAC permissions", async () => {
    const unauth = await request(app).get("/api/policies");
    assert.equal(unauth.status, 401);

    const opAudit = await request(app).get("/api/audit-logs").set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(opAudit.status, 403);

    const health = await request(app).get("/api/system/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.status, "healthy");
  });

  it("imports valid CSV via Worker Threads and deduplicates users & carriers", async () => {
    const csv = [
      "agent,userType,policy_number,premium_amount,company_name,category_name,policy_start_date,policy_end_date,account_name,email,firstname,phone,state,zip,dob,gender",
      "John Smith,Active Client,POL001,1000,ABC Insurance,Health,2025-01-01,2025-12-31,Robert Acc,robert@gmail.com,Robert,(555) 111-2222,NY,10001,1990-05-15,Male",
      "John Smith,Active Client,POL002,1500,XYZ Insurance,Auto,2025-02-01,2026-01-31,Robert Acc,robert@gmail.com,Robert,5551112222,NY,10001,1990-05-15,Male",
      "Jane Doe,Active Client,POL003,800,ABC Insurance,Home,2025-03-01,2027-03-01,John Acc,john@gmail.com,John,5553334444,CA,90001,1988-07-20,Male",
    ].join("\n");

    const filePath = path.join(tmpDir, "valid.csv");
    fs.writeFileSync(filePath, csv);

    const upload = await request(app)
      .post("/api/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("file", filePath);
    assert.equal(upload.status, 202);

    const job = await waitForImport(adminToken, upload.body.jobId);
    assert.equal(job.status, "Completed");
    assert.equal(job.successfulRecords, 3);
    assert.equal(job.failedRecords, 0);

    assert.equal(await models.User.countDocuments(), 2);
    assert.equal(await models.Policy.countDocuments(), 3);
    assert.equal(await models.PolicyCarrier.countDocuments(), 2);
    assert.equal(await models.Agent.countDocuments(), 2);

    // Re-import same file -> all duplicates skipped
    const reupload = await request(app)
      .post("/api/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("file", filePath);
    const job2 = await waitForImport(adminToken, reupload.body.jobId);
    assert.equal(job2.successfulRecords, 0);
    assert.equal(job2.duplicateRecords, 3);
  });

  it("imports valid XLSX workbook and handles partial validation errors", async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      {
        agent: "Alice Agent",
        firstname: "Elena",
        email: "elena@example.com",
        policy_number: "XLSX001",
        company_name: "Global Carrier",
        category_name: "Life",
        policy_start_date: "2026-01-01",
        policy_end_date: "2028-01-01",
      },
      {
        agent: "Alice Agent",
        firstname: "Bad Row",
        email: "invalid-email",
        policy_number: "XLSX002",
        company_name: "Global Carrier",
        category_name: "Life",
      },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Policies");
    const xlsxPath = path.join(tmpDir, "partial.xlsx");
    XLSX.writeFile(wb, xlsxPath);

    const upload = await request(app)
      .post("/api/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("file", xlsxPath);
    assert.equal(upload.status, 202);

    const job = await waitForImport(adminToken, upload.body.jobId);
    assert.equal(job.status, "Partially Completed");
    assert.equal(job.successfulRecords, 1);
    assert.equal(job.failedRecords, 1);
  });

  it("rejects unsupported file types and missing required columns", async () => {
    const txtPath = path.join(tmpDir, "bad.txt");
    fs.writeFileSync(txtPath, "hello");
    const badType = await request(app)
      .post("/api/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("file", txtPath);
    assert.equal(badType.status, 400);

    const missingColsPath = path.join(tmpDir, "missing.csv");
    fs.writeFileSync(missingColsPath, "foo,bar\n1,2\n");
    const upload = await request(app)
      .post("/api/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("file", missingColsPath);
    const job = await waitForImport(adminToken, upload.body.jobId);
    assert.equal(job.status, "Failed");
    assert.match(job.failureReason, /Missing required column/i);
  });

  it("searches policies by username/email including zero-policy & missing users (Task 1.3)", async () => {
    await models.User.create({ firstName: "NoPolicy", email: "empty@example.com" });

    const hit = await request(app)
      .get("/api/policies/search?username=robert@gmail.com")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(hit.status, 200);
    assert.equal(hit.body.policies.length, 2);

    const zero = await request(app)
      .get("/api/policies/search?username=empty@example.com")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(zero.status, 200);
    assert.equal(zero.body.policies.length, 0);

    const miss = await request(app)
      .get("/api/policies/search?username=doesnotexist@example.com")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(miss.status, 404);

    const bad = await request(app)
      .get("/api/policies/search")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(bad.status, 400);
  });

  it("aggregates policies per user strictly inside MongoDB (Task 1.4)", async () => {
    const res = await request(app)
      .get("/api/policies/aggregate/users?sortBy=totalPolicies&sortDir=desc")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data[0].email, "robert@gmail.com");
    assert.equal(res.body.data[0].totalPolicies, 2);
    const zeroUser = res.body.data.find((u) => u.email === "empty@example.com");
    assert.ok(zeroUser);
    assert.equal(zeroUser.totalPolicies, 0);
  });

  it("schedules, recovers, prevents duplicates, cancels, and retries messages (Task 2.2)", async () => {
    const past = await request(app)
      .post("/api/messages/schedule")
      .set("Authorization", `Bearer ${operatorToken}`)
      .send({ message: "Too late", day: "2020-01-01", time: "10:00" });
    assert.equal(past.status, 400);

    const future = await request(app)
      .post("/api/messages/schedule")
      .set("Authorization", `Bearer ${operatorToken}`)
      .send({ message: "Policy renewal reminder", day: "2027-06-15", time: "10:30", timezone: "Asia/Kolkata" });
    assert.equal(future.status, 201);
    const jobId = future.body.data._id;
    assert.equal(future.body.data.status, "Pending");
    // Must NOT be inserted immediately
    assert.equal(await models.Message.countDocuments({ scheduledJobId: jobId }), 0);

    // Cancel check
    const cancelled = await request(app)
      .patch(`/api/messages/scheduled/${jobId}/cancel`)
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.status, "Cancelled");

    // Simulate server crash mid-execution (stale Processing lock) and verify recovery + zero duplicate inserts
    const staleJob = await models.ScheduledJob.create({
      message: "Recovered after crash",
      scheduledDay: "2026-12-23",
      scheduledTime: "09:00",
      timezone: "Asia/Kolkata",
      executeAt: new Date(Date.now() - 60000),
      status: "Processing",
      lockedAt: new Date(Date.now() - 300000),
    });

    const scheduler = new SchedulerService({ staleLockMs: 60000 });
    await scheduler.recover();
    // Run a second tick to prove idempotency (no duplicate insertion)
    await scheduler.processDueJobs();

    const refreshed = await models.ScheduledJob.findById(staleJob._id).lean();
    assert.equal(refreshed.status, "Completed");
    assert.equal(await models.Message.countDocuments({ scheduledJobId: staleJob._id }), 1);
  });

  it("exports import summaries as CSV for Admin and denies Operator", async () => {
    const opRes = await request(app)
      .get("/api/import/jobs/export")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(opRes.status, 403);

    const adminRes = await request(app)
      .get("/api/import/jobs/export")
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(adminRes.status, 200);
    assert.match(adminRes.headers["content-type"], /text\/csv/);
    assert.match(adminRes.text, /Job ID,Filename,File Size \(Bytes\),Status/);
  });

  it("supports Admin platform user management with RBAC and self-protection", async () => {
    const opList = await request(app)
      .get("/api/auth/users")
      .set("Authorization", `Bearer ${operatorToken}`);
    assert.equal(opList.status, 403);

    const created = await request(app)
      .post("/api/auth/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "New Operator", email: "newop@test.local", password: "StrongPassword1!", role: "Operator" });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.passwordHash, undefined);
    const newId = created.body.data._id;

    const dup = await request(app)
      .post("/api/auth/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Dup Operator", email: "newop@test.local", password: "StrongPassword1!", role: "Operator" });
    assert.equal(dup.status, 409);

    const updated = await request(app)
      .patch(`/api/auth/users/${newId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ role: "Admin", isActive: false });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.role, "Admin");
    assert.equal(updated.body.data.isActive, false);

    // Deactivated user cannot log in
    const disabledLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "newop@test.local", password: "StrongPassword1!" });
    assert.equal(disabledLogin.status, 401);

    // Admin cannot deactivate self
    const meRes = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${adminToken}`);
    const selfDisable = await request(app)
      .patch(`/api/auth/users/${meRes.body.user.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    assert.equal(selfDisable.status, 400);
  });
});
