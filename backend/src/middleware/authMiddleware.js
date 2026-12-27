const jwt = require("jsonwebtoken");
const env = require("../config/env");
const AuthUser = require("../models/AuthUser");

function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user._id), email: user.email, role: user.role, name: user.name },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function signSseToken(user) {
  return jwt.sign(
    { sub: String(user._id), email: user.email, role: user.role, scope: "sse" },
    env.jwtSecret,
    { expiresIn: env.sseTokenExpiresIn }
  );
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.scope === "sse") {
      return res.status(401).json({ success: false, message: "Invalid token scope for REST API" });
    }

    const user = await AuthUser.findById(payload.sub).lean();
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "Account inactive or not found" });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}

async function authenticateSse(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const queryToken = req.query.token ? String(req.query.token).trim() : null;
    const token = bearerToken || queryToken;

    if (!token) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const payload = jwt.verify(token, env.jwtSecret);
    const user = await AuthUser.findById(payload.sub).lean();
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "Account inactive or not found" });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: "Invalid or expired stream token" });
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action",
      });
    }
    next();
  };
}

module.exports = {
  signAccessToken,
  signSseToken,
  authenticate,
  authenticateSse,
  authorize,
};
