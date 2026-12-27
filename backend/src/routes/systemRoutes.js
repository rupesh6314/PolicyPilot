const express = require("express");
const { getHealth, getMetrics, streamMetrics, getRestarts } = require("../controllers/systemController");
const { authenticate, authenticateSse, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/health", getHealth);
router.get("/metrics/stream", authenticateSse, authorize("Admin", "Operator"), streamMetrics);
router.get("/metrics", authenticate, authorize("Admin", "Operator"), getMetrics);
router.get("/restarts", authenticate, authorize("Admin", "Operator"), getRestarts);

module.exports = router;
