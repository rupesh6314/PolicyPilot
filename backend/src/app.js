const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const swaggerUi = require("swagger-ui-express");

const env = require("./config/env");
require("./models"); // register all Mongoose schemas on the main thread
const { openApiSpec } = require("./config/swagger");
const authRoutes = require("./routes/authRoutes");
const importRoutes = require("./routes/importRoutes");
const userRoutes = require("./routes/userRoutes");
const policyRoutes = require("./routes/policyRoutes");
const messageRoutes = require("./routes/messageRoutes");
const systemRoutes = require("./routes/systemRoutes");
const auditRoutes = require("./routes/auditRoutes");
const { notFoundHandler, errorHandler, AppError } = require("./middleware/errorMiddleware");

const app = express();

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigin.includes(origin) || env.corsOrigin.includes("*")) {
        return callback(null, true);
      }
      return callback(new AppError(`CORS policy denied origin: ${origin}`, 403));
    },
    credentials: true,
  })
);

app.use(
  rateLimit({
    windowMs: env.rateLimit.windowMs,
    max: env.rateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path.includes("/stream") || req.path.includes("/progress") || req.path === "/api/system/health",
  })
);

if (env.nodeEnv !== "test") {
  app.use(morgan("short"));
}

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// API Docs
app.get("/api/docs.json", (_req, res) => res.json(openApiSpec));
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: "PolicyPilot API Docs" }));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/import", importRoutes);
app.use("/api/users", userRoutes);
app.use("/api/policies", policyRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/system", systemRoutes);
app.use("/api/audit-logs", auditRoutes);

app.get("/", (_req, res) => {
  res.json({
    service: "PolicyPilot API",
    version: "1.0.0",
    docs: "/api/docs",
    health: "/api/system/health",
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
