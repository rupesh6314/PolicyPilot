const express = require("express");
const { listAuditLogs } = require("../controllers/auditController");
const { authenticate, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", authenticate, authorize("Admin"), listAuditLogs);

module.exports = router;
