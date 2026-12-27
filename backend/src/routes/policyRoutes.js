const express = require("express");
const {
  searchPoliciesByUsername,
  aggregatePoliciesByUser,
  listPolicies,
  getPolicyById,
  getFilterOptions,
  getAnalyticsSummary,
  exportPoliciesCsv,
  exportAggregateUsersCsv,
} = require("../controllers/policyController");
const { authenticate, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/search", authorize("Admin", "Operator"), searchPoliciesByUsername);
router.get("/aggregate/users/export", authorize("Admin"), exportAggregateUsersCsv);
router.get("/aggregate/users", authorize("Admin", "Operator"), aggregatePoliciesByUser);
router.get("/analytics/summary", authorize("Admin", "Operator"), getAnalyticsSummary);
router.get("/filters/options", authorize("Admin", "Operator"), getFilterOptions);
router.get("/export", authorize("Admin"), exportPoliciesCsv);
router.get("/", authorize("Admin", "Operator"), listPolicies);
router.get("/:id", authorize("Admin", "Operator"), getPolicyById);

module.exports = router;
