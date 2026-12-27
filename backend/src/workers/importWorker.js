const fs = require("fs");
const path = require("path");
const { workerData, parentPort } = require("worker_threads");
const { parse } = require("csv-parse/sync");
const XLSX = require("xlsx");
const mongoose = require("mongoose");

const Agent = require("../models/Agent");
const User = require("../models/User");
const UserAccount = require("../models/UserAccount");
const PolicyCategory = require("../models/PolicyCategory");
const PolicyCarrier = require("../models/PolicyCarrier");
const Policy = require("../models/Policy");
const {
  autoDetectColumnMapping,
  getMissingRequiredFields,
} = require("../constants/columnMapping");
const { parseFlexibleDate } = require("../utils/dateUtils");
const {
  cleanText,
  normalizeKey,
  normalizeEmail,
  isValidEmail,
  normalizePhone,
  normalizeZip,
  normalizeState,
  normalizeGender,
  parseNumber,
  parseIntOrNull,
} = require("../utils/normalizeUtils");

const MAX_STORED_ERRORS = 200;

function readSpreadsheetRows(filePath, ext) {
  if (ext === ".csv") {
    const content = fs.readFileSync(filePath, "utf8");
    const records = parse(content, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
      trim: false,
      relax_column_count: true,
    });
    const headers = records.length > 0 ? Object.keys(records[0]) : [];
    return { headers, rows: records };
  }

  const workbook = XLSX.readFile(filePath, { cellDates: true, raw: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { headers: [], rows: [] };
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

function getValue(rawRow, mapping, targetField) {
  const columnName = mapping[targetField];
  if (!columnName) return undefined;
  return rawRow[columnName];
}

function normalizeRow(rawRow, mapping, rowNumber) {
  const email = normalizeEmail(getValue(rawRow, mapping, "email"));
  const firstName = cleanText(getValue(rawRow, mapping, "firstName"));
  const policyNumber = cleanText(getValue(rawRow, mapping, "policyNumber"));
  const categoryName = cleanText(getValue(rawRow, mapping, "category_name"));
  const companyName = cleanText(getValue(rawRow, mapping, "company_name"));

  if (!email) {
    return { error: { row: rowNumber, policyNumber, email: null, field: "email", message: "Missing email (username identifier)" } };
  }
  if (!isValidEmail(email)) {
    return { error: { row: rowNumber, policyNumber, email, field: "email", message: `Invalid email format: ${email}` } };
  }
  if (!firstName) {
    return { error: { row: rowNumber, policyNumber, email, field: "firstName", message: "Missing first name / applicant name" } };
  }
  if (!policyNumber) {
    return { error: { row: rowNumber, policyNumber: null, email, field: "policyNumber", message: "Missing policy number" } };
  }
  if (!categoryName) {
    return { error: { row: rowNumber, policyNumber, email, field: "category_name", message: "Missing policy category" } };
  }
  if (!companyName) {
    return { error: { row: rowNumber, policyNumber, email, field: "company_name", message: "Missing policy carrier / company name" } };
  }

  const rawStart = getValue(rawRow, mapping, "policyStartDate");
  const rawEnd = getValue(rawRow, mapping, "policyEndDate");
  const rawDob = getValue(rawRow, mapping, "dob");

  const policyStartDate = parseFlexibleDate(rawStart);
  const policyEndDate = parseFlexibleDate(rawEnd);
  const dob = parseFlexibleDate(rawDob);

  if (cleanText(rawStart) && !policyStartDate) {
    return { error: { row: rowNumber, policyNumber, email, field: "policyStartDate", message: `Invalid policy start date: ${rawStart}` } };
  }
  if (cleanText(rawEnd) && !policyEndDate) {
    return { error: { row: rowNumber, policyNumber, email, field: "policyEndDate", message: `Invalid policy end date: ${rawEnd}` } };
  }
  if (policyStartDate && policyEndDate && policyStartDate > policyEndDate) {
    return { error: { row: rowNumber, policyNumber, email, field: "policyEndDate", message: "Policy end date cannot be before start date" } };
  }

  const agentName = cleanText(getValue(rawRow, mapping, "agentName"));
  const accountName = cleanText(getValue(rawRow, mapping, "accountName"));

  return {
    data: {
      rowNumber,
      agentName,
      agentKey: normalizeKey(agentName),
      firstName,
      email,
      dob,
      address: cleanText(getValue(rawRow, mapping, "address")),
      city: cleanText(getValue(rawRow, mapping, "city")),
      phoneNumber: normalizePhone(getValue(rawRow, mapping, "phoneNumber")),
      state: normalizeState(getValue(rawRow, mapping, "state")),
      zipCode: normalizeZip(getValue(rawRow, mapping, "zipCode")),
      gender: normalizeGender(getValue(rawRow, mapping, "gender")),
      userType: cleanText(getValue(rawRow, mapping, "userType")),
      accountName,
      accountKey: normalizeKey(accountName),
      accountType: cleanText(getValue(rawRow, mapping, "accountType")),
      category_name: categoryName,
      categoryKey: normalizeKey(categoryName),
      company_name: companyName,
      companyKey: normalizeKey(companyName),
      policyNumber,
      policyStartDate,
      policyEndDate,
      policyMode: parseIntOrNull(getValue(rawRow, mapping, "policyMode")),
      policyType: cleanText(getValue(rawRow, mapping, "policyType")),
      premiumAmount: parseNumber(getValue(rawRow, mapping, "premiumAmount")),
      premiumAmountWritten: parseNumber(getValue(rawRow, mapping, "premiumAmountWritten")),
      producer: cleanText(getValue(rawRow, mapping, "producer")),
      csr: cleanText(getValue(rawRow, mapping, "csr")),
    },
  };
}

async function upsertReferenceMap(Model, keyField, entries, buildSetOnInsert) {
  if (entries.length === 0) return { map: new Map(), insertedCount: 0 };

  const uniqueMap = new Map();
  for (const item of entries) {
    if (!item.key) continue;
    if (!uniqueMap.has(item.key)) uniqueMap.set(item.key, item);
  }
  const uniqueItems = [...uniqueMap.values()];
  if (uniqueItems.length === 0) return { map: new Map(), insertedCount: 0 };

  const ops = uniqueItems.map((item) => ({
    updateOne: {
      filter: { [keyField]: item.key },
      update: { $setOnInsert: buildSetOnInsert(item) },
      upsert: true,
    },
  }));

  const res = await Model.bulkWrite(ops, { ordered: false });
  const docs = await Model.find(
    { [keyField]: { $in: uniqueItems.map((i) => i.key) } },
    { _id: 1, [keyField]: 1 }
  ).lean();

  const idMap = new Map(docs.map((doc) => [doc[keyField], doc._id]));
  return { map: idMap, insertedCount: res.upsertedCount || 0 };
}

async function run() {
  const { filePath, fileExtension, mongodbUri, importJobObjectId, customMapping, batchSize = 250 } = workerData;
  const startedAt = Date.now();

  await mongoose.connect(mongodbUri, { autoIndex: true, serverSelectionTimeoutMS: 10000 });

  try {
    const ext = (fileExtension || path.extname(filePath)).toLowerCase();
    const { headers, rows } = readSpreadsheetRows(filePath, ext);

    if (!headers.length || !rows.length) {
      throw new Error("The uploaded file contains no data rows.");
    }

    const autoMapping = autoDetectColumnMapping(headers);
    const mapping = customMapping && Object.keys(customMapping).length > 0
      ? { ...autoMapping, ...customMapping }
      : autoMapping;

    const missingFields = getMissingRequiredFields(mapping);
    if (missingFields.length > 0) {
      throw new Error(`Missing required column mapping(s): ${missingFields.join(", ")}`);
    }

    const totalRecords = rows.length;
    let processedRecords = 0;
    let successfulRecords = 0;
    let failedRecords = 0;
    let duplicateRecords = 0;
    let totalErrors = 0;
    const errors = [];
    const entityCounts = {
      agents: 0,
      users: 0,
      userAccounts: 0,
      categories: 0,
      carriers: 0,
      policies: 0,
    };

    const pushError = (err) => {
      totalErrors += 1;
      if (errors.length < MAX_STORED_ERRORS) {
        errors.push(err);
      }
    };

    const totalBatches = Math.ceil(totalRecords / batchSize);

    parentPort.postMessage({
      type: "progress",
      status: "Processing",
      columnMapping: mapping,
      totalRecords,
      processedRecords,
      remainingRecords: totalRecords,
      successfulRecords,
      failedRecords,
      duplicateRecords,
      entityCounts,
      errors,
      totalErrors,
      batchIndex: 0,
      totalBatches,
      rowsPerSec: 0,
      etaSeconds: null,
    });

    const jobOid = new mongoose.Types.ObjectId(importJobObjectId);
    const seenPolicyNumbersInFile = new Set();

    for (let offset = 0; offset < rows.length; offset += batchSize) {
      const batchStartMs = Date.now();
      const batchIndex = Math.floor(offset / batchSize) + 1;
      const slice = rows.slice(offset, offset + batchSize);
      const validRows = [];
      let batchInserted = 0;
      let batchDuplicates = 0;
      let batchFailed = 0;

      for (let i = 0; i < slice.length; i += 1) {
        const rowNumber = offset + i + 2; // 1-indexed + header row
        const result = normalizeRow(slice[i], mapping, rowNumber);
        if (result.error) {
          failedRecords += 1;
          batchFailed += 1;
          pushError(result.error);
          continue;
        }
        if (seenPolicyNumbersInFile.has(result.data.policyNumber)) {
          duplicateRecords += 1;
          batchDuplicates += 1;
          continue;
        }
        seenPolicyNumbersInFile.add(result.data.policyNumber);
        validRows.push(result.data);
      }

      if (validRows.length > 0) {
        // 1. Upsert lookup entities in parallel
        const [agentsRes, categoriesRes, carriersRes, accountsRes] = await Promise.all([
          upsertReferenceMap(
            Agent,
            "agentKey",
            validRows.filter((r) => r.agentKey).map((r) => ({ key: r.agentKey, agentName: r.agentName })),
            (item) => ({ agentKey: item.key, agentName: item.agentName })
          ),
          upsertReferenceMap(
            PolicyCategory,
            "categoryKey",
            validRows.map((r) => ({ key: r.categoryKey, category_name: r.category_name })),
            (item) => ({ categoryKey: item.key, category_name: item.category_name })
          ),
          upsertReferenceMap(
            PolicyCarrier,
            "companyKey",
            validRows.map((r) => ({ key: r.companyKey, company_name: r.company_name })),
            (item) => ({ companyKey: item.key, company_name: item.company_name })
          ),
          upsertReferenceMap(
            UserAccount,
            "accountKey",
            validRows.filter((r) => r.accountKey).map((r) => ({ key: r.accountKey, accountName: r.accountName, accountType: r.accountType })),
            (item) => ({ accountKey: item.key, accountName: item.accountName, accountType: item.accountType })
          ),
        ]);

        entityCounts.agents += agentsRes.insertedCount;
        entityCounts.categories += categoriesRes.insertedCount;
        entityCounts.carriers += carriersRes.insertedCount;
        entityCounts.userAccounts += accountsRes.insertedCount;

        // 2. Deduplicate and upsert Users by normalized lowercase email
        const userOpsMap = new Map();
        for (const r of validRows) {
          const accountId = r.accountKey ? accountsRes.map.get(r.accountKey) : null;
          if (!userOpsMap.has(r.email)) {
            userOpsMap.set(r.email, {
              row: r,
              accountIds: accountId ? [accountId] : [],
            });
          } else if (accountId) {
            userOpsMap.get(r.email).accountIds.push(accountId);
          }
        }

        const userBulkOps = [...userOpsMap.values()].map(({ row, accountIds }) => {
          const update = {
            $setOnInsert: {
              email: row.email,
              firstName: row.firstName,
              dob: row.dob,
              address: row.address,
              city: row.city,
              phoneNumber: row.phoneNumber,
              state: row.state,
              zipCode: row.zipCode,
              gender: row.gender,
              userType: row.userType,
            },
          };
          if (accountIds.length > 0) {
            update.$addToSet = { accountIds: { $each: accountIds } };
          }
          return {
            updateOne: {
              filter: { email: row.email },
              update,
              upsert: true,
            },
          };
        });

        const userBulkRes = await User.bulkWrite(userBulkOps, { ordered: false });
        entityCounts.users += userBulkRes.upsertedCount || 0;

        const emailsInBatch = [...userOpsMap.keys()];
        const userDocs = await User.find({ email: { $in: emailsInBatch } }, { _id: 1, email: 1 }).lean();
        const userIdMap = new Map(userDocs.map((u) => [u.email, u._id]));

        // 3. Upsert Policies by unique policyNumber (duplicates skipped idempotently)
        const policyOps = [];
        for (const r of validRows) {
          const userId = userIdMap.get(r.email);
          const policyCategoryId = categoriesRes.map.get(r.categoryKey);
          const companyId = carriersRes.map.get(r.companyKey);
          const accountId = r.accountKey ? accountsRes.map.get(r.accountKey) : null;
          const agentId = r.agentKey ? agentsRes.map.get(r.agentKey) : null;

          if (!userId || !policyCategoryId || !companyId) {
            failedRecords += 1;
            batchFailed += 1;
            pushError({
              row: r.rowNumber,
              policyNumber: r.policyNumber,
              email: r.email,
              field: "references",
              message: "Failed to resolve required MongoDB ObjectId reference",
            });
            continue;
          }

          policyOps.push({
            updateOne: {
              filter: { policyNumber: r.policyNumber },
              update: {
                $setOnInsert: {
                  policyNumber: r.policyNumber,
                  policyStartDate: r.policyStartDate,
                  policyEndDate: r.policyEndDate,
                  policyCategoryId,
                  companyId,
                  userId,
                  accountId,
                  agentId,
                  policyMode: r.policyMode,
                  policyType: r.policyType,
                  premiumAmount: r.premiumAmount,
                  premiumAmountWritten: r.premiumAmountWritten,
                  producer: r.producer,
                  csr: r.csr,
                  originalApplicantName: r.firstName,
                  originalAccountName: r.accountName,
                  importJobId: jobOid,
                },
              },
              upsert: true,
            },
          });
        }

        if (policyOps.length > 0) {
          const policyRes = await Policy.bulkWrite(policyOps, { ordered: false });
          const insertedPolicies = policyRes.upsertedCount || 0;
          const matchedExisting = policyRes.matchedCount || 0;
          entityCounts.policies += insertedPolicies;
          successfulRecords += insertedPolicies;
          duplicateRecords += matchedExisting;
          batchInserted += insertedPolicies;
          batchDuplicates += matchedExisting;
        }
      }

      processedRecords = Math.min(totalRecords, offset + slice.length);
      const remainingRecords = Math.max(0, totalRecords - processedRecords);
      const batchDurationMs = Date.now() - batchStartMs;
      const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000);
      const rowsPerSec = Math.round(processedRecords / elapsedSec);
      const etaSeconds = rowsPerSec > 0 && remainingRecords > 0
        ? Math.max(1, Math.ceil(remainingRecords / rowsPerSec))
        : 0;

      parentPort.postMessage({
        type: "progress",
        status: "Processing",
        columnMapping: mapping,
        totalRecords,
        processedRecords,
        remainingRecords,
        successfulRecords,
        failedRecords,
        duplicateRecords,
        entityCounts,
        errors,
        totalErrors,
        batchIndex,
        totalBatches,
        batchRowStart: offset + 2,
        batchRowEnd: offset + slice.length + 1,
        batchInserted,
        batchDuplicates,
        batchFailed,
        batchDurationMs,
        rowsPerSec,
        etaSeconds,
      });
    }

    let finalStatus = "Completed";
    if (successfulRecords === 0 && duplicateRecords === 0 && failedRecords > 0) {
      finalStatus = "Failed";
    } else if (failedRecords > 0) {
      finalStatus = "Partially Completed";
    }

    const totalDurationMs = Date.now() - startedAt;
    const finalRowsPerSec = totalDurationMs > 0 ? Math.round(processedRecords / (totalDurationMs / 1000)) : processedRecords;

    parentPort.postMessage({
      type: "done",
      status: finalStatus,
      columnMapping: mapping,
      totalRecords,
      processedRecords,
      remainingRecords: Math.max(0, totalRecords - processedRecords),
      successfulRecords,
      failedRecords,
      duplicateRecords,
      entityCounts,
      errors,
      totalErrors,
      durationMs: totalDurationMs,
      batchIndex: totalBatches,
      totalBatches,
      rowsPerSec: finalRowsPerSec,
      etaSeconds: 0,
    });
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  parentPort.postMessage({
    type: "error",
    message: err.message || "Worker import failed",
  });
});
