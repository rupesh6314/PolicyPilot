const express = require("express");
const { listUsers, getUserById, exportUsersCsv } = require("../controllers/userController");
const { authenticate, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/export", authorize("Admin"), exportUsersCsv);
router.get("/", authorize("Admin", "Operator"), listUsers);
router.get("/:id", authorize("Admin", "Operator"), getUserById);

module.exports = router;
