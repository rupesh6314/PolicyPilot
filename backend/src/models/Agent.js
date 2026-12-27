const mongoose = require("mongoose");

const agentSchema = new mongoose.Schema(
  {
    agentName: { type: String, required: true, trim: true },
    agentKey: { type: String, required: true, unique: true, lowercase: true, trim: true },
  },
  { timestamps: true, collection: "agents" }
);

module.exports = mongoose.model("Agent", agentSchema);
