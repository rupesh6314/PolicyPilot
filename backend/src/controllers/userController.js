const mongoose = require("mongoose");
const User = require("../models/User");
const Policy = require("../models/Policy");
const { escapeRegex } = require("../utils/normalizeUtils");
const { formatDateYMD, getPolicyExpiryStatus } = require("../utils/dateUtils");
const { sendCsvDownload } = require("../services/exportService");
const { logAudit } = require("../services/auditService");
const { AppError } = require("../middleware/errorMiddleware");

function buildUserFilter(query) {
  const filter = {};
  if (query.q && String(query.q).trim()) {
    const rx = new RegExp(escapeRegex(String(query.q).trim()), "i");
    filter.$or = [{ firstName: rx }, { email: rx }, { phoneNumber: rx }, { city: rx }];
  }
  if (query.state && String(query.state).trim() && query.state !== "all") {
    filter.state = String(query.state).trim().toUpperCase();
  }
  if (query.gender && String(query.gender).trim() && query.gender !== "all") {
    filter.gender = query.gender === "unspecified" ? null : String(query.gender).trim();
  }
  if (query.userType && String(query.userType).trim() && query.userType !== "all") {
    filter.userType = String(query.userType).trim();
  }
  return filter;
}

async function listUsers(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const sortBy = ["firstName", "email", "state", "createdAt"].includes(req.query.sortBy)
      ? req.query.sortBy
      : "firstName";
    const sortDir = req.query.sortDir === "desc" ? -1 : 1;

    const filter = buildUserFilter(req.query);

    const [users, total] = await Promise.all([
      User.find(filter)
        .sort({ [sortBy]: sortDir })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const userIds = users.map((u) => u._id);
    const counts = userIds.length > 0
      ? await Policy.aggregate([
          { $match: { userId: { $in: userIds } } },
          { $group: { _id: "$userId", policyCount: { $sum: 1 }, totalPremium: { $sum: { $ifNull: ["$premiumAmount", 0] } } } },
        ])
      : [];
    const countMap = new Map(counts.map((c) => [String(c._id), c]));

    const enriched = users.map((u) => {
      const stat = countMap.get(String(u._id));
      return {
        ...u,
        policyCount: stat ? stat.policyCount : 0,
        totalPremium: stat ? Number(stat.totalPremium.toFixed(2)) : 0,
      };
    });

    res.json({
      success: true,
      data: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getUserById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid user identifier", 400);
    }

    const user = await User.findById(id).populate("accountIds", "accountName accountType").lean();
    if (!user) {
      throw new AppError("Customer not found", 404);
    }

    const policies = await Policy.find({ userId: user._id })
      .populate("companyId", "company_name")
      .populate("policyCategoryId", "category_name")
      .populate("accountId", "accountName accountType")
      .populate("agentId", "agentName")
      .sort({ policyEndDate: -1 })
      .lean();

    const formattedPolicies = policies.map((p) => ({
      _id: p._id,
      policyNumber: p.policyNumber,
      carrier: p.companyId?.company_name || null,
      category: p.policyCategoryId?.category_name || null,
      accountName: p.accountId?.accountName || p.originalAccountName || null,
      accountType: p.accountId?.accountType || null,
      agentName: p.agentId?.agentName || null,
      startDate: formatDateYMD(p.policyStartDate),
      endDate: formatDateYMD(p.policyEndDate),
      status: getPolicyExpiryStatus(p.policyEndDate),
      premiumAmount: p.premiumAmount,
      policyType: p.policyType,
      policyMode: p.policyMode,
      originalApplicantName: p.originalApplicantName,
    }));

    res.json({
      success: true,
      data: {
        user,
        policies: formattedPolicies,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function exportUsersCsv(req, res, next) {
  try {
    const filter = buildUserFilter(req.query);
    const users = await User.find(filter).sort({ firstName: 1 }).lean();

    await logAudit({
      req,
      action: "DATA_EXPORT",
      resource: "User",
      outcome: "success",
      metadata: { format: "csv", rowCount: users.length },
    });

    sendCsvDownload(
      res,
      `policypilot-customers-${formatDateYMD(new Date())}.csv`,
      [
        { label: "First Name", value: "firstName" },
        { label: "Email (Username)", value: "email" },
        { label: "Phone", value: "phoneNumber" },
        { label: "State", value: "state" },
        { label: "City", value: "city" },
        { label: "ZIP Code", value: "zipCode" },
        { label: "Gender", value: "gender" },
        { label: "User Type", value: "userType" },
        { label: "DOB", value: (u) => formatDateYMD(u.dob) || "" },
      ],
      users
    );
  } catch (err) {
    next(err);
  }
}

module.exports = { listUsers, getUserById, exportUsersCsv };
