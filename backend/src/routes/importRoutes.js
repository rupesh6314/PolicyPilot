const express = require("express");
const {
  getDefaultMapping,
  previewImport,
  uploadAndImport,
  listImportJobs,
  getImportJobById,
  streamImportProgress,
  exportImportJobsCsv,
} = require("../controllers/importController");
const { authenticate, authenticateSse, authorize } = require("../middleware/authMiddleware");
const { uploadSpreadsheet } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.get("/mapping/default", authenticate, authorize("Admin", "Operator"), getDefaultMapping);
router.post("/preview", authenticate, authorize("Admin"), uploadSpreadsheet.single("file"), previewImport);
router.post("/", authenticate, authorize("Admin"), uploadSpreadsheet.single("file"), uploadAndImport);
router.get("/jobs/export", authenticate, authorize("Admin"), exportImportJobsCsv);
router.get("/jobs", authenticate, authorize("Admin", "Operator"), listImportJobs);
router.get("/jobs/:id/progress", authenticateSse, authorize("Admin", "Operator"), streamImportProgress);
router.get("/jobs/:id", authenticate, authorize("Admin", "Operator"), getImportJobById);

module.exports = router;
