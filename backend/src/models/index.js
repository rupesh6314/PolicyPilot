// Ensures all Mongoose models are registered on the default connection
module.exports = {
  Agent: require("./Agent"),
  User: require("./User"),
  UserAccount: require("./UserAccount"),
  PolicyCategory: require("./PolicyCategory"),
  PolicyCarrier: require("./PolicyCarrier"),
  Policy: require("./Policy"),
  ImportJob: require("./ImportJob"),
  ScheduledJob: require("./ScheduledJob"),
  Message: require("./Message"),
  AuditLog: require("./AuditLog"),
  SystemRestart: require("./SystemRestart"),
  AuthUser: require("./AuthUser"),
};
