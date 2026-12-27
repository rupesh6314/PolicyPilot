function serialize(level, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
  };
  return JSON.stringify(entry);
}

const logger = {
  info(message, meta) {
    console.log(serialize("INFO", message, meta));
  },
  warn(message, meta) {
    console.warn(serialize("WARN", message, meta));
  },
  error(message, meta) {
    console.error(serialize("ERROR", message, meta));
  },
  debug(message, meta) {
    if (process.env.NODE_ENV !== "production") {
      console.log(serialize("DEBUG", message, meta));
    }
  },
};

module.exports = logger;
