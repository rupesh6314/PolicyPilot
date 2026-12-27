const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, index: true },
    dob: { type: Date, default: null },
    address: { type: String, default: null, trim: true },
    city: { type: String, default: null, trim: true },
    phoneNumber: { type: String, default: null, trim: true },
    state: { type: String, default: null, trim: true, uppercase: true, index: true },
    zipCode: { type: String, default: null, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    gender: {
      type: String,
      enum: ["Male", "Female", "Other", null],
      default: null,
    },
    userType: { type: String, default: null, trim: true, index: true },
    accountIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "UserAccount" }],
  },
  { timestamps: true, collection: "users" }
);

userSchema.index({ firstName: "text", email: "text" });

module.exports = mongoose.model("User", userSchema);
