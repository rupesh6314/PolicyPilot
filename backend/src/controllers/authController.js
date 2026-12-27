const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { z } = require("zod");
const AuthUser = require("../models/AuthUser");
const { signAccessToken, signSseToken } = require("../middleware/authMiddleware");
const { logAudit } = require("../services/auditService");
const { AppError } = require("../middleware/errorMiddleware");

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const createAuthUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(["Admin", "Operator"]).default("Operator"),
});

const updateAuthUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(["Admin", "Operator"]).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
});

async function login(req, res, next) {
  try {
    const parsed = loginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const user = await AuthUser.findOne({ email }).select("+passwordHash");
    if (!user || !user.isActive) {
      await logAudit({
        req,
        action: "AUTH_LOGIN",
        resource: "AuthUser",
        outcome: "failure",
        metadata: { email, reason: "invalid_credentials_or_inactive" },
      });
      throw new AppError("Invalid email or password", 401);
    }

    const match = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!match) {
      await logAudit({
        req,
        actor: user,
        action: "AUTH_LOGIN",
        resource: "AuthUser",
        resourceId: String(user._id),
        outcome: "failure",
        metadata: { reason: "wrong_password" },
      });
      throw new AppError("Invalid email or password", 401);
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAccessToken(user);

    await logAudit({
      req,
      actor: user,
      action: "AUTH_LOGIN",
      resource: "AuthUser",
      resourceId: String(user._id),
      outcome: "success",
    });

    res.json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        lastLoginAt: user.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    await logAudit({
      req,
      action: "AUTH_LOGOUT",
      resource: "AuthUser",
      resourceId: String(req.user._id),
      outcome: "success",
    });
    res.json({ success: true, message: "Logged out successfully" });
  } catch (err) {
    next(err);
  }
}

async function me(req, res) {
  res.json({
    success: true,
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      lastLoginAt: req.user.lastLoginAt,
    },
  });
}

async function issueSseToken(req, res) {
  const token = signSseToken(req.user);
  res.json({ success: true, token });
}

async function listAuthUsers(_req, res, next) {
  try {
    const users = await AuthUser.find()
      .select("name email role isActive lastLoginAt createdAt")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
}

async function createAuthUser(req, res, next) {
  try {
    const parsed = createAuthUserSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const existing = await AuthUser.findOne({ email }).lean();
    if (existing) {
      throw new AppError("An account with this email already exists", 409);
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const created = await AuthUser.create({
      name: parsed.name,
      email,
      passwordHash,
      role: parsed.role,
      isActive: true,
    });

    await logAudit({
      req,
      action: "AUTH_USER_CREATED",
      resource: "AuthUser",
      resourceId: String(created._id),
      outcome: "success",
      metadata: { email: created.email, role: created.role },
    });

    res.status(201).json({
      success: true,
      data: {
        _id: created._id,
        name: created.name,
        email: created.email,
        role: created.role,
        isActive: created.isActive,
        lastLoginAt: created.lastLoginAt,
        createdAt: created.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateAuthUser(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid user identifier", 400);
    }

    const parsed = updateAuthUserSchema.parse(req.body);
    const user = await AuthUser.findById(id);
    if (!user) {
      throw new AppError("Account not found", 404);
    }

    const isSelf = String(user._id) === String(req.user._id);
    if (isSelf && parsed.isActive === false) {
      throw new AppError("You cannot deactivate your own account", 400);
    }
    if (isSelf && parsed.role && parsed.role !== user.role) {
      throw new AppError("You cannot change your own role", 400);
    }

    const changes = {};
    if (parsed.name !== undefined) {
      user.name = parsed.name;
      changes.name = parsed.name;
    }
    if (parsed.role !== undefined) {
      user.role = parsed.role;
      changes.role = parsed.role;
    }
    if (parsed.isActive !== undefined) {
      user.isActive = parsed.isActive;
      changes.isActive = parsed.isActive;
    }
    if (parsed.password !== undefined) {
      user.passwordHash = await bcrypt.hash(parsed.password, 12);
      changes.passwordUpdated = true;
    }

    await user.save();

    await logAudit({
      req,
      action: "AUTH_USER_UPDATED",
      resource: "AuthUser",
      resourceId: String(user._id),
      outcome: "success",
      metadata: { email: user.email, changes },
    });

    res.json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { login, logout, me, issueSseToken, listAuthUsers, createAuthUser, updateAuthUser };
