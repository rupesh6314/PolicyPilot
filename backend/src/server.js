const app = require("./app");
const env = require("./config/env");
const { connectDatabase, disconnectDatabase } = require("./config/database");
const { cpuMonitorService } = require("./services/cpuMonitorService");
const { schedulerService } = require("./services/schedulerService");
const logger = require("./utils/logger");

let server = null;

async function startServer() {
  await connectDatabase();

  server = app.listen(env.port, () => {
    logger.info("PolicyPilot API server listening", {
      port: env.port,
      env: env.nodeEnv,
      docs: `http://localhost:${env.port}/api/docs`,
      pm2Managed: cpuMonitorService.isPm2Managed(),
    });
  });

  if (env.cpuMonitor.enabled) {
    cpuMonitorService.start();
  }

  if (env.scheduler.enabled) {
    schedulerService.start();
  }
}

async function shutdown(signal) {
  logger.info("Graceful shutdown initiated", { signal });
  cpuMonitorService.stop();
  schedulerService.stop();

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { reason: String(reason) });
});

startServer().catch((err) => {
  logger.error("Failed to start server", { error: err.message });
  process.exit(1);
});
