const mongoose = require("mongoose");

const userAccountSchema = new mongoose.Schema(
  {
    accountName: { type: String, required: true, trim: true },
    accountKey: { type: String, required: true, unique: true, lowercase: true, trim: true },
    accountType: { type: String, default: null, trim: true, index: true },
  },
  { timestamps: true, collection: "user_accounts" }
);

module.exports = mongoose.model("UserAccount", userAccountSchema);
