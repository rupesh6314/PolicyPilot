const bcrypt = require("bcryptjs");
const { connectDatabase, disconnectDatabase } = require("../config/database");
const env = require("../config/env");
const AuthUser = require("../models/AuthUser");
const logger = require("../utils/logger");

async function upsertAccount({ name, email, password, role }) {
  if (!password) {
    throw new Error(`Missing password env variable for ${role} seed account (${email})`);
  }
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);

  const existing = await AuthUser.findOne({ email: normalizedEmail });
  if (existing) {
    existing.name = name;
    existing.role = role;
    existing.passwordHash = passwordHash;
    existing.isActive = true;
    await existing.save();
    logger.info("Updated seeded auth user", { email: normalizedEmail, role });
  } else {
    await AuthUser.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role,
      isActive: true,
    });
    logger.info("Created seeded auth user", { email: normalizedEmail, role });
  }
}

async function run() {
  await connectDatabase();
  await upsertAccount({
    name: env.seed.adminName,
    email: env.seed.adminEmail,
    password: env.seed.adminPassword,
    role: "Admin",
  });
  await upsertAccount({
    name: env.seed.operatorName,
    email: env.seed.operatorEmail,
    password: env.seed.operatorPassword,
    role: "Operator",
  });
  await disconnectDatabase();
}

run().catch((err) => {
  logger.error("Auth seed failed", { error: err.message });
  process.exit(1);
});
