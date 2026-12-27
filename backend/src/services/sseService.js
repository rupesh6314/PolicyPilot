const EventEmitter = require("events");

class SseHub extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
  }

  emitImportProgress(jobId, payload) {
    this.emit(`import:${jobId}`, payload);
    this.emit("import:any", { jobId, ...payload });
  }

  emitCpuMetric(sample) {
    this.emit("cpu:metric", sample);
  }

  emitCpuRestart(event) {
    this.emit("cpu:restart", event);
  }
}

const sseHub = new SseHub();

function setupSseResponse(res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }
}

function sendSseEvent(res, eventName, data) {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

module.exports = { sseHub, setupSseResponse, sendSseEvent };
