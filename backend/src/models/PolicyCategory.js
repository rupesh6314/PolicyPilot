const mongoose = require("mongoose");

const policyCategorySchema = new mongoose.Schema(
  {
    category_name: { type: String, required: true, trim: true },
    categoryKey: { type: String, required: true, unique: true, lowercase: true, trim: true },
  },
  { timestamps: true, collection: "policy_categories" }
);

module.exports = mongoose.model("PolicyCategory", policyCategorySchema);
