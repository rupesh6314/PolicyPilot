const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseFlexibleDate,
  parseScheduledDateTime,
  getPolicyExpiryStatus,
} = require("../src/utils/dateUtils");
const {
  normalizeEmail,
  isValidEmail,
  normalizePhone,
  normalizeZip,
  normalizeState,
  normalizeGender,
  csvCell,
} = require("../src/utils/normalizeUtils");
const { autoDetectColumnMapping, getMissingRequiredFields } = require("../src/constants/columnMapping");

describe("Normalization & Date Utilities", () => {
  it("normalizes email addresses and validates format", () => {
    assert.equal(normalizeEmail("  Robert@Gmail.COM "), "robert@gmail.com");
    assert.equal(isValidEmail("robert@gmail.com"), true);
    assert.equal(isValidEmail("not-an-email"), false);
  });

  it("normalizes formatted phone numbers to 10 digits", () => {
    assert.equal(normalizePhone("(336) 768-1433"), "3367681433");
    assert.equal(normalizePhone("+1 (336) 768-1433"), "3367681433");
    assert.equal(normalizePhone("8677356559"), "8677356559");
    assert.equal(normalizePhone(""), null);
  });

  it("cleans malformed assessment ZIP codes", () => {
    assert.equal(normalizeZip("27104-____"), "27104");
    assert.equal(normalizeZip("27101-3843"), "27101-3843");
    assert.equal(normalizeZip("  "), null);
  });

  it("normalizes state and gender safely", () => {
    assert.equal(normalizeState(" nc "), "NC");
    assert.equal(normalizeGender("male"), "Male");
    assert.equal(normalizeGender("FEMALE"), "Female");
    assert.equal(normalizeGender(""), null);
  });

  it("protects CSV exports against formula injection", () => {
    assert.equal(csvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
    assert.equal(csvCell('The Bond Exchange, Inc.'), '"The Bond Exchange, Inc."');
  });

  it("parses ISO, M/D/YYYY, and Excel serial dates", () => {
    assert.equal(parseFlexibleDate("2018-11-02").toISOString().slice(0, 10), "2018-11-02");
    assert.equal(parseFlexibleDate("11/02/2018").toISOString().slice(0, 10), "2018-11-02");
    assert.equal(parseFlexibleDate(43406).toISOString().slice(0, 10), "2018-11-02");
    assert.equal(parseFlexibleDate("not-a-date"), null);
  });

  it("converts scheduled date/time in Asia/Kolkata accurately to UTC", () => {
    const res = parseScheduledDateTime("2026-12-25", "10:30", "Asia/Kolkata");
    assert.equal(res.valid, true);
    assert.equal(res.executeAt.toISOString(), "2026-12-25T05:00:00.000Z");

    const badDate = parseScheduledDateTime("2026-02-30", "10:30", "Asia/Kolkata");
    assert.equal(badDate.valid, false);

    const badTime = parseScheduledDateTime("2026-12-25", "25:99", "Asia/Kolkata");
    assert.equal(badTime.valid, false);
  });

  it("classifies policy expiry statuses accurately without assuming missing dates are active", () => {
    const now = new Date("2026-12-23T00:00:00.000Z");
    assert.equal(getPolicyExpiryStatus(null, now), "Missing Date");
    assert.equal(getPolicyExpiryStatus("2020-07-19", now), "Expired");
    assert.equal(getPolicyExpiryStatus("2027-01-05", now), "Expiring <= 30d");
    assert.equal(getPolicyExpiryStatus("2027-02-10", now), "Expiring <= 60d");
    assert.equal(getPolicyExpiryStatus("2027-06-01", now), "Active");
  });

  it("auto-detects assessment CSV column mapping", () => {
    const headers = ["agent", "firstname", "email", "policy_number", "company_name", "category_name"];
    const mapping = autoDetectColumnMapping(headers);
    assert.deepEqual(getMissingRequiredFields(mapping), []);
    assert.equal(mapping.policyNumber, "policy_number");
    assert.equal(mapping.email, "email");
  });
});
