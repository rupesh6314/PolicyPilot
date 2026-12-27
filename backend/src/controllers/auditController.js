const AuditLog = require("../models/AuditLog");
const { escapeRegex } = require("../utils/normalizeUtils");

async function listAuditLogs(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));

    const filter = {};
    if (req.query.action && req.query.action !== "all") {
      filter.action = String(req.query.action).trim();
    }
    if (req.query.outcome && req.query.outcome !== "all") {
      filter.outcome = String(req.query.outcome).trim();
    }
    if (req.query.actor && String(req.query.actor).trim()) {
      filter.actorEmail = new RegExp(escapeRegex(String(req.query.actor).trim()), "i");
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
    }

    const [items, total, actions] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter),
      AuditLog.distinct("action"),
    ]);

    res.json({
      success: true,
      data: items,
      availableActions: actions.sort(),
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

module.exports = { listAuditLogs };
