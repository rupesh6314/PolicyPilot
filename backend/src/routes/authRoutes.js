const express = require("express");
const {
  login,
  logout,
  me,
  issueSseToken,
  listAuthUsers,
  createAuthUser,
  updateAuthUser,
} = require("../controllers/authController");
const { authenticate, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/login", login);
router.post("/logout", authenticate, logout);
router.get("/me", authenticate, me);
router.post("/sse-token", authenticate, issueSseToken);
router.get("/users", authenticate, authorize("Admin"), listAuthUsers);
router.post("/users", authenticate, authorize("Admin"), createAuthUser);
router.patch("/users/:id", authenticate, authorize("Admin"), updateAuthUser);

module.exports = router;
