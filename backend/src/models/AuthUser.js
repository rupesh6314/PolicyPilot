const mongoose = require("mongoose");

const authUserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["Admin", "Operator"], default: "Operator", index: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "auth_users" }
);

module.exports = mongoose.model("AuthUser", authUserSchema);
