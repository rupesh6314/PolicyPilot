const express = require("express");
const {
  scheduleMessage,
  listScheduledJobs,
  listMessages,
  cancelScheduledJob,
  retryScheduledJob,
} = require("../controllers/messageController");
const { authenticate, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.post("/schedule", authorize("Admin", "Operator"), scheduleMessage);
router.get("/scheduled", authorize("Admin", "Operator"), listScheduledJobs);
router.patch("/scheduled/:id/cancel", authorize("Admin", "Operator"), cancelScheduledJob);
router.post("/scheduled/:id/retry", authorize("Admin", "Operator"), retryScheduledJob);
router.get("/", authorize("Admin", "Operator"), listMessages);

module.exports = router;
