const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const env = require("../config/env");

const ALLOWED_EXTENSIONS = new Set([".csv", ".xlsx", ".xls"]);
const ALLOWED_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "text/plain",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
]);

const uploadDir = path.resolve(__dirname, "../../uploads");

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const safeName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;
    cb(null, safeName);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error("Unsupported file type. Only .csv, .xlsx, and .xls files are allowed.");
    err.statusCode = 400;
    return cb(err);
  }
  if (file.mimetype && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
    const err = new Error(`Unsupported MIME type: ${file.mimetype}`);
    err.statusCode = 400;
    return cb(err);
  }
  cb(null, true);
}

const uploadSpreadsheet = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.uploadMaxMb * 1024 * 1024,
    files: 1,
  },
});

module.exports = { uploadSpreadsheet, ALLOWED_EXTENSIONS };
