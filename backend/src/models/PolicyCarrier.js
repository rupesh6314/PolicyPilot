const mongoose = require("mongoose");

const policyCarrierSchema = new mongoose.Schema(
  {
    company_name: { type: String, required: true, trim: true },
    companyKey: { type: String, required: true, unique: true, lowercase: true, trim: true },
  },
  { timestamps: true, collection: "policy_carriers" }
);

module.exports = mongoose.model("PolicyCarrier", policyCarrierSchema);
