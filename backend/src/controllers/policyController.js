const mongoose = require("mongoose");
const User = require("../models/User");
const Policy = require("../models/Policy");
const PolicyCarrier = require("../models/PolicyCarrier");
const PolicyCategory = require("../models/PolicyCategory");
const Agent = require("../models/Agent");
const ImportJob = require("../models/ImportJob");
const { escapeRegex, normalizeEmail } = require("../utils/normalizeUtils");
const { formatDateYMD, getPolicyExpiryStatus } = require("../utils/dateUtils");
const { sendCsvDownload } = require("../services/exportService");
const { logAudit } = require("../services/auditService");
const { AppError } = require("../middleware/errorMiddleware");

function mapPolicyRow(p) {
  return {
    _id: p._id,
    policyNumber: p.policyNumber,
    startDate: formatDateYMD(p.policyStartDate),
    endDate: formatDateYMD(p.policyEndDate),
    policyStartDate: p.policyStartDate,
    policyEndDate: p.policyEndDate,
    status: getPolicyExpiryStatus(p.policyEndDate),
    carrier: p.companyId?.company_name || null,
    companyId: p.companyId?._id || p.companyId || null,
    category: p.policyCategoryId?.category_name || null,
    policyCategoryId: p.policyCategoryId?._id || p.policyCategoryId || null,
    user: p.userId
      ? {
          _id: p.userId._id,
          firstName: p.userId.firstName,
          email: p.userId.email,
          state: p.userId.state,
        }
      : null,
    accountName: p.accountId?.accountName || p.originalAccountName || null,
    accountType: p.accountId?.accountType || null,
    agentName: p.agentId?.agentName || null,
    premiumAmount: p.premiumAmount,
    policyType: p.policyType,
    policyMode: p.policyMode,
    producer: p.producer,
    csr: p.csr,
    originalApplicantName: p.originalApplicantName,
    originalAccountName: p.originalAccountName,
  };
}

function buildPolicyFilter(query) {
  const filter = {};
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 86400000);
  const in60 = new Date(now.getTime() + 60 * 86400000);

  if (query.carrierId && mongoose.Types.ObjectId.isValid(query.carrierId)) {
    filter.companyId = new mongoose.Types.ObjectId(query.carrierId);
  }
  if (query.categoryId && mongoose.Types.ObjectId.isValid(query.categoryId)) {
    filter.policyCategoryId = new mongoose.Types.ObjectId(query.categoryId);
  }
  if (query.agentId && mongoose.Types.ObjectId.isValid(query.agentId)) {
    filter.agentId = new mongoose.Types.ObjectId(query.agentId);
  }
  if (query.startDate) {
    const start = new Date(query.startDate);
    if (!Number.isNaN(start.getTime())) {
      filter.policyStartDate = { ...(filter.policyStartDate || {}), $gte: start };
    }
  }
  if (query.endDate) {
    const end = new Date(query.endDate);
    if (!Number.isNaN(end.getTime())) {
      filter.policyEndDate = { ...(filter.policyEndDate || {}), $lte: end };
    }
  }
  if (query.status && query.status !== "all") {
    switch (query.status) {
      case "active":
        filter.policyEndDate = { ...(filter.policyEndDate || {}), $gte: now };
        break;
      case "expired":
        filter.policyEndDate = { ...(filter.policyEndDate || {}), $lt: now };
        break;
      case "expiring30":
        filter.policyEndDate = { $gte: now, $lte: in30 };
        break;
      case "expiring60":
        filter.policyEndDate = { $gte: now, $lte: in60 };
        break;
      case "missing":
        filter.policyEndDate = null;
        break;
      default:
        break;
    }
  }
  return filter;
}

// Mandatory Task 1.3: GET /api/policies/search?username=<email>
async function searchPoliciesByUsername(req, res, next) {
  try {
    const rawUsername = req.query.username !== undefined ? String(req.query.username).trim() : "";
    const searchBy = req.query.searchBy === "firstName" ? "firstName" : "email";

    if (!rawUsername) {
      throw new AppError("Query parameter 'username' is required", 400);
    }

    let user = null;
    if (searchBy === "email") {
      const normalized = normalizeEmail(rawUsername);
      user = await User.findOne({ email: normalized })
        .populate("accountIds", "accountName accountType")
        .lean();
    } else {
      const rx = new RegExp(`^${escapeRegex(rawUsername)}$`, "i");
      user = await User.findOne({ firstName: rx })
        .populate("accountIds", "accountName accountType")
        .lean();
      if (!user) {
        const fuzzy = new RegExp(escapeRegex(rawUsername), "i");
        user = await User.findOne({ firstName: fuzzy })
          .populate("accountIds", "accountName accountType")
          .lean();
      }
    }

    await logAudit({
      req,
      action: "POLICY_SEARCH",
      resource: "Policy",
      outcome: user ? "success" : "failure",
      metadata: { searchBy, found: Boolean(user) },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: `No user found matching ${searchBy}: ${rawUsername}`,
        usernameIdentifier: "email",
        user: null,
        policies: [],
      });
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

    return res.json({
      success: true,
      usernameIdentifier: "email",
      user: {
        _id: user._id,
        firstName: user.firstName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        address: user.address,
        city: user.city,
        state: user.state,
        zipCode: user.zipCode,
        dob: formatDateYMD(user.dob),
        gender: user.gender,
        userType: user.userType,
        accounts: user.accountIds || [],
      },
      totalPolicies: formattedPolicies.length,
      policies: formattedPolicies,
    });
  } catch (err) {
    next(err);
  }
}

// Mandatory Task 1.4: GET /api/policies/aggregate/users (pure MongoDB Aggregation Pipeline)
async function aggregatePoliciesByUser(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const search = req.query.search ? String(req.query.search).trim() : "";
    const minPolicies = Math.max(0, Number.parseInt(req.query.minPolicies, 10) || 0);
    const sortBy = req.query.sortBy === "user" ? "user" : "totalPolicies";
    const sortDir = req.query.sortDir === "asc" ? 1 : -1;

    const matchUser = {};
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      matchUser.$or = [{ firstName: rx }, { email: rx }];
    }

    const pipeline = [
      ...(Object.keys(matchUser).length > 0 ? [{ $match: matchUser }] : []),
      {
        $lookup: {
          from: "policies",
          localField: "_id",
          foreignField: "userId",
          as: "policy",
        },
      },
      {
        $unwind: {
          path: "$policy",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "policy_carriers",
          localField: "policy.companyId",
          foreignField: "_id",
          as: "carrierDoc",
        },
      },
      {
        $unwind: {
          path: "$carrierDoc",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "policy_categories",
          localField: "policy.policyCategoryId",
          foreignField: "_id",
          as: "categoryDoc",
        },
      },
      {
        $unwind: {
          path: "$categoryDoc",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: "$_id",
          user: { $first: "$firstName" },
          email: { $first: "$email" },
          state: { $first: "$state" },
          userType: { $first: "$userType" },
          totalPolicies: {
            $sum: { $cond: [{ $ifNull: ["$policy._id", false] }, 1, 0] },
          },
          totalPremium: {
            $sum: { $ifNull: ["$policy.premiumAmount", 0] },
          },
          policies: {
            $push: {
              $cond: [
                { $ifNull: ["$policy._id", false] },
                {
                  policyId: "$policy._id",
                  policyNumber: "$policy.policyNumber",
                  carrier: "$carrierDoc.company_name",
                  category: "$categoryDoc.category_name",
                  startDate: "$policy.policyStartDate",
                  endDate: "$policy.policyEndDate",
                  premiumAmount: "$policy.premiumAmount",
                  policyType: "$policy.policyType",
                },
                "$$REMOVE",
              ],
            },
          },
        },
      },
      ...(minPolicies > 0 ? [{ $match: { totalPolicies: { $gte: minPolicies } } }] : []),
      {
        $project: {
          _id: 0,
          userId: "$_id",
          user: 1,
          email: 1,
          state: 1,
          userType: 1,
          totalPolicies: 1,
          totalPremium: { $round: ["$totalPremium", 2] },
          policies: 1,
        },
      },
      {
        $sort: sortBy === "user"
          ? { user: sortDir, email: 1 }
          : { totalPolicies: sortDir, user: 1, email: 1 },
      },
      {
        $facet: {
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          meta: [{ $count: "total" }],
        },
      },
    ];

    const [result] = await Policy.db.collection("users").aggregate(pipeline).toArray();
    const rows = result?.data || [];
    const total = result?.meta?.[0]?.total || 0;

    res.json({
      success: true,
      data: rows,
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

async function listPolicies(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const sortBy = ["policyNumber", "policyStartDate", "policyEndDate", "premiumAmount", "createdAt"].includes(req.query.sortBy)
      ? req.query.sortBy
      : "policyEndDate";
    const sortDir = req.query.sortDir === "asc" ? 1 : -1;

    const filter = buildPolicyFilter(req.query);

    if (req.query.q && String(req.query.q).trim()) {
      const q = String(req.query.q).trim();
      const rx = new RegExp(escapeRegex(q), "i");
      const matchingUsers = await User.find({ $or: [{ firstName: rx }, { email: rx }] }, { _id: 1 }).lean();
      const matchingUserIds = matchingUsers.map((u) => u._id);
      filter.$or = [
        { policyNumber: rx },
        { originalApplicantName: rx },
        ...(matchingUserIds.length > 0 ? [{ userId: { $in: matchingUserIds } }] : []),
      ];
    }

    const [items, total] = await Promise.all([
      Policy.find(filter)
        .populate("userId", "firstName email state")
        .populate("companyId", "company_name")
        .populate("policyCategoryId", "category_name")
        .populate("accountId", "accountName accountType")
        .populate("agentId", "agentName")
        .sort({ [sortBy]: sortDir })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Policy.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: items.map(mapPolicyRow),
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

async function getPolicyById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid policy identifier", 400);
    }

    const policy = await Policy.findById(id)
      .populate("userId")
      .populate("companyId", "company_name")
      .populate("policyCategoryId", "category_name")
      .populate("accountId", "accountName accountType")
      .populate("agentId", "agentName")
      .lean();

    if (!policy) {
      throw new AppError("Policy not found", 404);
    }

    res.json({
      success: true,
      data: mapPolicyRow(policy),
    });
  } catch (err) {
    next(err);
  }
}

async function getFilterOptions(_req, res, next) {
  try {
    const [carriers, categories, agents, states] = await Promise.all([
      PolicyCarrier.find({}, { company_name: 1 }).sort({ company_name: 1 }).lean(),
      PolicyCategory.find({}, { category_name: 1 }).sort({ category_name: 1 }).lean(),
      Agent.find({}, { agentName: 1 }).sort({ agentName: 1 }).lean(),
      User.distinct("state", { state: { $ne: null } }),
    ]);

    res.json({
      success: true,
      carriers,
      categories,
      agents,
      states: states.filter(Boolean).sort(),
    });
  } catch (err) {
    next(err);
  }
}

async function getAnalyticsSummary(_req, res, next) {
  try {
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 86400000);
    const in60 = new Date(now.getTime() + 60 * 86400000);

    const [
      totalUsers,
      totalPolicies,
      totalCarriers,
      totalCategories,
      totalAgents,
      activePolicies,
      expiredPolicies,
      expiring30Days,
      expiring60Days,
      missingEndDate,
      carrierDist,
      categoryDist,
      agentDist,
      multiPolicyUsers,
      recentImports,
      dateBounds,
    ] = await Promise.all([
      User.countDocuments(),
      Policy.countDocuments(),
      PolicyCarrier.countDocuments(),
      PolicyCategory.countDocuments(),
      Agent.countDocuments(),
      Policy.countDocuments({ policyEndDate: { $gte: now } }),
      Policy.countDocuments({ policyEndDate: { $lt: now } }),
      Policy.countDocuments({ policyEndDate: { $gte: now, $lte: in30 } }),
      Policy.countDocuments({ policyEndDate: { $gte: now, $lte: in60 } }),
      Policy.countDocuments({ policyEndDate: null }),
      Policy.aggregate([
        { $group: { _id: "$companyId", count: { $sum: 1 }, totalPremium: { $sum: { $ifNull: ["$premiumAmount", 0] } } } },
        { $lookup: { from: "policy_carriers", localField: "_id", foreignField: "_id", as: "carrier" } },
        { $unwind: "$carrier" },
        { $project: { _id: 0, carrierId: "$_id", name: "$carrier.company_name", count: 1, totalPremium: { $round: ["$totalPremium", 2] } } },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ]),
      Policy.aggregate([
        { $group: { _id: "$policyCategoryId", count: { $sum: 1 }, totalPremium: { $sum: { $ifNull: ["$premiumAmount", 0] } } } },
        { $lookup: { from: "policy_categories", localField: "_id", foreignField: "_id", as: "category" } },
        { $unwind: "$category" },
        { $project: { _id: 0, categoryId: "$_id", name: "$category.category_name", count: 1, totalPremium: { $round: ["$totalPremium", 2] } } },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ]),
      Policy.aggregate([
        { $match: { agentId: { $ne: null } } },
        { $group: { _id: "$agentId", count: { $sum: 1 }, totalPremium: { $sum: { $ifNull: ["$premiumAmount", 0] } } } },
        { $lookup: { from: "agents", localField: "_id", foreignField: "_id", as: "agent" } },
        { $unwind: "$agent" },
        { $project: { _id: 0, name: "$agent.agentName", count: 1, totalPremium: { $round: ["$totalPremium", 2] } } },
        { $sort: { count: -1 } },
      ]),
      Policy.aggregate([
        { $group: { _id: "$userId", count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $count: "total" },
      ]),
      ImportJob.find().select("-storedPath -errors").sort({ createdAt: -1 }).limit(5).lean(),
      Policy.aggregate([
        {
          $group: {
            _id: null,
            minStart: { $min: "$policyStartDate" },
            maxStart: { $max: "$policyStartDate" },
            minEnd: { $min: "$policyEndDate" },
            maxEnd: { $max: "$policyEndDate" },
            totalPremium: { $sum: { $ifNull: ["$premiumAmount", 0] } },
          },
        },
      ]),
    ]);

    const bounds = dateBounds[0] || {};

    res.json({
      success: true,
      kpis: {
        totalUsers,
        totalPolicies,
        totalCarriers,
        totalCategories,
        totalAgents,
        multiPolicyUsers: multiPolicyUsers[0]?.total || 0,
        totalPremium: bounds.totalPremium ? Number(bounds.totalPremium.toFixed(2)) : 0,
      },
      expiry: {
        active: activePolicies,
        expired: expiredPolicies,
        expiring30Days,
        expiring60Days,
        missingEndDate,
        dateRange: {
          minStartDate: formatDateYMD(bounds.minStart),
          maxStartDate: formatDateYMD(bounds.maxStart),
          minEndDate: formatDateYMD(bounds.minEnd),
          maxEndDate: formatDateYMD(bounds.maxEnd),
        },
      },
      distributions: {
        carriers: carrierDist,
        categories: categoryDist,
        agents: agentDist,
      },
      recentImports,
    });
  } catch (err) {
    next(err);
  }
}

async function exportPoliciesCsv(req, res, next) {
  try {
    const filter = buildPolicyFilter(req.query);
    const items = await Policy.find(filter)
      .populate("userId", "firstName email state")
      .populate("companyId", "company_name")
      .populate("policyCategoryId", "category_name")
      .populate("accountId", "accountName")
      .populate("agentId", "agentName")
      .sort({ policyEndDate: -1 })
      .lean();

    const rows = items.map(mapPolicyRow);

    await logAudit({
      req,
      action: "DATA_EXPORT",
      resource: "Policy",
      outcome: "success",
      metadata: { format: "csv", rowCount: rows.length },
    });

    sendCsvDownload(
      res,
      `policypilot-policies-${formatDateYMD(new Date())}.csv`,
      [
        { label: "Policy Number", value: "policyNumber" },
        { label: "Customer", value: (r) => r.user?.firstName || "" },
        { label: "Email (Username)", value: (r) => r.user?.email || "" },
        { label: "Carrier", value: "carrier" },
        { label: "Category", value: "category" },
        { label: "Account", value: "accountName" },
        { label: "Agent", value: "agentName" },
        { label: "Start Date", value: "startDate" },
        { label: "End Date", value: "endDate" },
        { label: "Status", value: "status" },
        { label: "Premium", value: "premiumAmount" },
        { label: "Policy Type", value: "policyType" },
      ],
      rows
    );
  } catch (err) {
    next(err);
  }
}

async function exportAggregateUsersCsv(req, res, next) {
  try {
    const rows = await Policy.db.collection("users").aggregate([
      {
        $lookup: {
          from: "policies",
          localField: "_id",
          foreignField: "userId",
          as: "policy",
        },
      },
      { $unwind: { path: "$policy", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "policy_carriers",
          localField: "policy.companyId",
          foreignField: "_id",
          as: "carrierDoc",
        },
      },
      { $unwind: { path: "$carrierDoc", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: "$_id",
          user: { $first: "$firstName" },
          email: { $first: "$email" },
          state: { $first: "$state" },
          totalPolicies: { $sum: { $cond: [{ $ifNull: ["$policy._id", false] }, 1, 0] } },
          totalPremium: { $sum: { $ifNull: ["$policy.premiumAmount", 0] } },
          policyNumbers: { $push: { $cond: [{ $ifNull: ["$policy.policyNumber", false] }, "$policy.policyNumber", "$$REMOVE"] } },
          carriers: { $addToSet: { $cond: [{ $ifNull: ["$carrierDoc.company_name", false] }, "$carrierDoc.company_name", "$$REMOVE"] } },
        },
      },
      { $sort: { totalPolicies: -1, user: 1 } },
    ]).toArray();

    await logAudit({
      req,
      action: "DATA_EXPORT",
      resource: "PolicyAggregation",
      outcome: "success",
      metadata: { format: "csv", rowCount: rows.length },
    });

    sendCsvDownload(
      res,
      `policypilot-user-aggregation-${formatDateYMD(new Date())}.csv`,
      [
        { label: "User", value: "user" },
        { label: "Email", value: "email" },
        { label: "State", value: "state" },
        { label: "Total Policies", value: "totalPolicies" },
        { label: "Total Premium", value: (r) => Number((r.totalPremium || 0).toFixed(2)) },
        { label: "Policy Numbers", value: (r) => (r.policyNumbers || []).join("; ") },
        { label: "Carriers", value: (r) => (r.carriers || []).join("; ") },
      ],
      rows
    );
  } catch (err) {
    next(err);
  }
}

module.exports = {
  searchPoliciesByUsername,
  aggregatePoliciesByUser,
  listPolicies,
  getPolicyById,
  getFilterOptions,
  getAnalyticsSummary,
  exportPoliciesCsv,
  exportAggregateUsersCsv,
};
