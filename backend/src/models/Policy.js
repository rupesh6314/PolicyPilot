const mongoose = require("mongoose");

const policySchema = new mongoose.Schema(
  {
    policyNumber: { type: String, required: true, unique: true, trim: true },
    policyStartDate: { type: Date, default: null, index: true },
    policyEndDate: { type: Date, default: null, index: true },
    policyCategoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PolicyCategory",
      required: true,
      index: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PolicyCarrier",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "UserAccount",
      default: null,
      index: true,
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agent",
      default: null,
      index: true,
    },
    policyMode: { type: Number, default: null },
    policyType: { type: String, default: null, trim: true },
    premiumAmount: { type: Number, default: null },
    premiumAmountWritten: { type: Number, default: null },
    producer: { type: String, default: null, trim: true },
    csr: { type: String, default: null, trim: true },
    originalApplicantName: { type: String, default: null, trim: true },
    originalAccountName: { type: String, default: null, trim: true },
    importJobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ImportJob",
      default: null,
      index: true,
    },
  },
  { timestamps: true, collection: "policies" }
);

policySchema.index({ userId: 1, policyEndDate: -1 });
policySchema.index({ companyId: 1, policyCategoryId: 1 });

module.exports = mongoose.model("Policy", policySchema);
