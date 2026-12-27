// Canonical mapping between spreadsheet column headers and PolicyPilot database fields.
// Keys are target logical fields; values list default header aliases checked during auto-detection.

const TARGET_FIELD_DEFINITIONS = [
  { key: "agentName", label: "Agent Name", collection: "agents", required: false, aliases: ["agent", "agent_name", "agentName"] },
  { key: "firstName", label: "First Name / Applicant", collection: "users", required: true, aliases: ["firstname", "first_name", "firstName", "name", "user_name"] },
  { key: "email", label: "Email (Username ID)", collection: "users", required: true, aliases: ["email", "email_address", "username", "user_email"] },
  { key: "dob", label: "Date of Birth", collection: "users", required: false, aliases: ["dob", "date_of_birth", "birth_date"] },
  { key: "address", label: "Address", collection: "users", required: false, aliases: ["address", "street_address"] },
  { key: "city", label: "City", collection: "users", required: false, aliases: ["city"] },
  { key: "phoneNumber", label: "Phone Number", collection: "users", required: false, aliases: ["phone", "phone_number", "phoneNumber", "mobile"] },
  { key: "state", label: "State", collection: "users", required: false, aliases: ["state"] },
  { key: "zipCode", label: "ZIP Code", collection: "users", required: false, aliases: ["zip", "zip_code", "zipCode", "postal_code"] },
  { key: "gender", label: "Gender", collection: "users", required: false, aliases: ["gender", "sex"] },
  { key: "userType", label: "User Type", collection: "users", required: false, aliases: ["userType", "user_type"] },
  { key: "accountName", label: "Account Name", collection: "user_accounts", required: false, aliases: ["account_name", "accountName"] },
  { key: "accountType", label: "Account Type", collection: "user_accounts", required: false, aliases: ["account_type", "accountType"] },
  { key: "category_name", label: "Policy Category (LOB)", collection: "policy_categories", required: true, aliases: ["category_name", "categoryName", "category", "lob"] },
  { key: "company_name", label: "Policy Carrier", collection: "policy_carriers", required: true, aliases: ["company_name", "companyName", "carrier", "company"] },
  { key: "policyNumber", label: "Policy Number", collection: "policies", required: true, aliases: ["policy_number", "policyNumber", "policy_no"] },
  { key: "policyStartDate", label: "Policy Start Date", collection: "policies", required: false, aliases: ["policy_start_date", "policyStartDate", "start_date"] },
  { key: "policyEndDate", label: "Policy End Date", collection: "policies", required: false, aliases: ["policy_end_date", "policyEndDate", "end_date"] },
  { key: "policyMode", label: "Policy Mode", collection: "policies", required: false, aliases: ["policy_mode", "policyMode"] },
  { key: "policyType", label: "Policy Type", collection: "policies", required: false, aliases: ["policy_type", "policyType"] },
  { key: "premiumAmount", label: "Premium Amount", collection: "policies", required: false, aliases: ["premium_amount", "premiumAmount", "premium"] },
  { key: "premiumAmountWritten", label: "Premium Written", collection: "policies", required: false, aliases: ["premium_amount_written", "premiumAmountWritten"] },
  { key: "producer", label: "Producer", collection: "policies", required: false, aliases: ["producer"] },
  { key: "csr", label: "CSR", collection: "policies", required: false, aliases: ["csr"] },
];

const REQUIRED_TARGET_FIELDS = TARGET_FIELD_DEFINITIONS.filter((f) => f.required).map((f) => f.key);

const DEFAULT_CSV_TO_FIELD_MAP = {
  agent: "agentName",
  userType: "userType",
  policy_mode: "policyMode",
  producer: "producer",
  policy_number: "policyNumber",
  premium_amount_written: "premiumAmountWritten",
  premium_amount: "premiumAmount",
  policy_type: "policyType",
  company_name: "company_name",
  category_name: "category_name",
  policy_start_date: "policyStartDate",
  policy_end_date: "policyEndDate",
  csr: "csr",
  account_name: "accountName",
  email: "email",
  gender: "gender",
  firstname: "firstName",
  city: "city",
  account_type: "accountType",
  phone: "phoneNumber",
  address: "address",
  state: "state",
  zip: "zipCode",
  dob: "dob",
};

function autoDetectColumnMapping(headers) {
  const normalizedHeaders = new Map(
    headers.map((h) => [String(h).trim().toLowerCase().replace(/[\s-]+/g, "_"), h])
  );
  const mapping = {};

  for (const field of TARGET_FIELD_DEFINITIONS) {
    let matched = null;
    for (const alias of field.aliases) {
      const exact = headers.find((h) => String(h).trim() === alias);
      if (exact) {
        matched = exact;
        break;
      }
      const normalized = alias.toLowerCase().replace(/[\s-]+/g, "_");
      if (normalizedHeaders.has(normalized)) {
        matched = normalizedHeaders.get(normalized);
        break;
      }
    }
    if (matched) {
      mapping[field.key] = matched;
    }
  }
  return mapping;
}

function getMissingRequiredFields(mapping) {
  return REQUIRED_TARGET_FIELDS.filter((field) => !mapping[field]);
}

module.exports = {
  TARGET_FIELD_DEFINITIONS,
  REQUIRED_TARGET_FIELDS,
  DEFAULT_CSV_TO_FIELD_MAP,
  autoDetectColumnMapping,
  getMissingRequiredFields,
};
