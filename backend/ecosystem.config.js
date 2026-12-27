module.exports = {
  apps: [
    {
      name: "policypilot-api",
      script: "./src/server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 10,
      min_uptime: "10s",
      restart_delay: 2000,
      watch: false,
      env: {
        NODE_ENV: "production",
        PORT: 5000,
        CPU_MONITOR_ENABLED: "true",
        CPU_MONITOR_MODE: "system",
        CPU_THRESHOLD_PERCENT: "70",
        CPU_AUTO_RESTART: "true",
      },
      env_development: {
        NODE_ENV: "development",
        PORT: 5000,
      },
    },
  ],
};
