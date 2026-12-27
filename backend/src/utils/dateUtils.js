const { DateTime } = require("luxon");

function parseFlexibleDate(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  // Handle Excel serial date numbers
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value < 1 || value > 2958465) return null;
    const utcMs = Math.round((value - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // ISO YYYY-MM-DD (exact UTC midnight)
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const dt = DateTime.fromFormat(raw, "yyyy-MM-dd", { zone: "utc" });
    return dt.isValid ? dt.toJSDate() : null;
  }

  // Try ISO full timestamp
  let dt = DateTime.fromISO(raw, { zone: "utc" });
  if (dt.isValid) return dt.toJSDate();

  // Common spreadsheet formats
  const formats = ["M/d/yyyy", "MM/dd/yyyy", "d-M-yyyy", "dd-MM-yyyy", "M-d-yyyy", "yyyy/MM/dd"];
  for (const fmt of formats) {
    dt = DateTime.fromFormat(raw, fmt, { zone: "utc" });
    if (dt.isValid) return dt.toJSDate();
  }

  // Fallback numeric string Excel serial
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const num = Number(raw);
    if (num >= 10000 && num <= 80000) {
      return parseFlexibleDate(num);
    }
  }

  return null;
}

function isValidTimezone(tz) {
  if (!tz || typeof tz !== "string") return false;
  return DateTime.now().setZone(tz).isValid;
}

function parseScheduledDateTime(day, time, timezone = "Asia/Kolkata") {
  if (!isValidTimezone(timezone)) {
    return { valid: false, error: `Invalid timezone: ${timezone}` };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || "").trim())) {
    return { valid: false, error: "day must be in YYYY-MM-DD format" };
  }
  if (!/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/.test(String(time || "").trim())) {
    return { valid: false, error: "time must be in HH:mm (24-hour) format" };
  }

  const normalizedTime = String(time).trim().length === 5 ? `${String(time).trim()}:00` : String(time).trim();
  const dt = DateTime.fromFormat(`${String(day).trim()} ${normalizedTime}`, "yyyy-MM-dd HH:mm:ss", {
    zone: timezone,
  });

  if (!dt.isValid) {
    return { valid: false, error: dt.invalidExplanation || "Invalid calendar date/time" };
  }

  return {
    valid: true,
    executeAt: dt.toUTC().toJSDate(),
    isoLocal: dt.toISO(),
    timezone,
    normalizedTime: normalizedTime.slice(0, 5),
  };
}

function getPolicyExpiryStatus(endDate, referenceDate = new Date()) {
  if (!endDate) return "Missing Date";
  const end = endDate instanceof Date ? endDate : new Date(endDate);
  if (Number.isNaN(end.getTime())) return "Missing Date";

  const nowMs = referenceDate.getTime();
  const endMs = end.getTime();
  if (endMs < nowMs) return "Expired";

  const daysRemaining = Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24));
  if (daysRemaining <= 30) return "Expiring <= 30d";
  if (daysRemaining <= 60) return "Expiring <= 60d";
  return "Active";
}

function formatDateYMD(date) {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

module.exports = {
  parseFlexibleDate,
  isValidTimezone,
  parseScheduledDateTime,
  getPolicyExpiryStatus,
  formatDateYMD,
};
