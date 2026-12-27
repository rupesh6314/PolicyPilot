const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanText(value) {
  if (value === undefined || value === null) return null;
  const cleaned = String(value).replace(/\s+/g, " ").trim();
  return cleaned === "" ? null : cleaned;
}

function normalizeKey(value) {
  const cleaned = cleanText(value);
  return cleaned ? cleaned.toLowerCase() : null;
}

function normalizeEmail(value) {
  const cleaned = cleanText(value);
  return cleaned ? cleaned.toLowerCase() : null;
}

function isValidEmail(value) {
  return Boolean(value && EMAIL_REGEX.test(value));
}

function normalizePhone(value) {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  const digits = cleaned.replace(/\D/g, "");
  if (!digits) return null;
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

function normalizeZip(value) {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  // Handle partially masked ZIP entries like "27104-____"
  const partialZip = cleaned.match(/^(\d{5})-_+$/);
  if (partialZip) return partialZip[1];
  return cleaned;
}

function normalizeState(value) {
  const cleaned = cleanText(value);
  return cleaned ? cleaned.toUpperCase() : null;
}

function normalizeGender(value) {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (lower === "male" || lower === "m") return "Male";
  if (lower === "female" || lower === "f") return "Female";
  return "Other";
}

function parseNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseIntOrNull(value) {
  const num = parseNumber(value);
  return num === null ? null : Math.trunc(num);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function csvCell(value) {
  if (value === undefined || value === null) return "";
  let str = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  // Protect spreadsheet users against CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

module.exports = {
  cleanText,
  normalizeKey,
  normalizeEmail,
  isValidEmail,
  normalizePhone,
  normalizeZip,
  normalizeState,
  normalizeGender,
  parseNumber,
  parseIntOrNull,
  escapeRegex,
  csvCell,
};
