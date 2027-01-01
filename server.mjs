import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import handler from "./api/chat.js";
import { loadTraces, appendTrace, summarizeTraces } from "./lib/ledger.js";
import { ChaosController, listPlaybooks } from "./lib/chaos.js";
import { CircuitBreaker } from "./lib/circuit-breaker.mjs";
import { MetricsRegistry } from "./lib/metrics.mjs";

const root = process.cwd();
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 1024 * 256;
let traces = loadTraces();
const chaos = new ChaosController();
const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 10_000 });
const metrics = new MetricsRegistry();

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon"
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function recordTrace(entry) {
  traces = appendTrace(entry);
}

async function readJsonBody(req) {
  let raw = "";
  let tooLarge = false;

  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
      tooLarge = true;
      break;
    }
  }

  if (tooLarge) return { error: "Payload too large", status: 413 };
  try {
    return { body: raw ? JSON.parse(raw) : {} };
  } catch {
    return { error: "Invalid JSON body", status: 400 };
  }
}

http.createServer(async (req, res) => {
  const started = performance.now();
  const reqId = crypto.randomUUID().slice(0, 8);
  const urlPath = (req.url || "/").split("?")[0];

  res.setHeader("X-Request-Id", reqId);

  if (urlPath === "/healthz") {
    metrics.recordRequest(req.method || "GET", "/healthz", 200);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ status: "ok", breaker: breaker.snapshot() }));
  }

  if (urlPath === "/readyz") {
    const ready = breaker.state !== "OPEN";
    const status = ready ? 200 : 503;
    metrics.recordRequest(req.method || "GET", "/readyz", status);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ready, breaker: breaker.snapshot() }));
  }

  if (urlPath === "/metrics") {
    metrics.recordRequest(req.method || "GET", "/metrics", 200);
    res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" });
    return res.end(metrics.toPrometheus(breaker.snapshot()));
  }

  if (urlPath === "/api/health") {
    metrics.recordRequest(req.method || "GET", "/api/health", 200);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({
      status: "ok",
      service: "aegis-core",
      uptimeSec: Math.round(process.uptime()),
      traceCount: traces.length,
      chaos: chaos.snapshot(),
      breaker: breaker.snapshot()
    }));
  }

  if (urlPath === "/api/traces") {
    metrics.recordRequest(req.method || "GET", "/api/traces", 200);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ traces: traces.slice(0, 25) }));
  }

  if (urlPath === "/api/metrics") {
    metrics.recordRequest(req.method || "GET", "/api/metrics", 200);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({
      service: "aegis-core",
      summary: summarizeTraces(traces),
      chaos: chaos.snapshot(),
      breaker: breaker.snapshot()
    }));
  }

  if (urlPath === "/api/chaos") {
    if (req.method === "GET") {
      metrics.recordRequest("GET", "/api/chaos", 200);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({
        active: chaos.snapshot(),
        playbooks: listPlaybooks()
      }));
    }

    if (req.method === "POST") {
      const parsed = await readJsonBody(req);
      if (parsed.error) {
        metrics.recordRequest("POST", "/api/chaos", parsed.status);
        res.writeHead(parsed.status, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: parsed.error, reqId }));
      }
      const { profile = "clear", delayMs } = parsed.body || {};
      const active = chaos.setProfile(profile, delayMs);
      metrics.recordRequest("POST", "/api/chaos", 200);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ active, reqId }));
    }

    metrics.recordRequest(req.method || "OTHER", "/api/chaos", 405);
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ error: "Method not allowed", reqId }));
  }

  if (urlPath === "/api/chat") {
    const parsed = await readJsonBody(req);
    if (parsed.error) {
      metrics.recordRequest(req.method || "POST", "/api/chat", parsed.status);
      res.writeHead(parsed.status, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ error: parsed.error, reqId }));
    }
    req.body = parsed.body;

    const origEnd = res.end.bind(res);
    let logged = false;
    const finalizeTrace = () => {
      if (logged) return;
      logged = true;
      const status = res.statusCode || 200;
      metrics.recordRequest(req.method || "POST", "/api/chat", status);
      const durationMs = Math.round(performance.now() - started);
      recordTrace({
        id: reqId,
        at: new Date().toISOString(),
        stage: Number(req.body?.stage ?? 0),
        status,
        durationMs,
        chaos: chaos.snapshot().id,
        preview: String(req.body?.message || "").slice(0, 80)
      });
    };

    res.status = (code) => {
      res.statusCode = code;
      return res;
    };

    res.json = (data) => {
      if (!res.headersSent) {
        res.writeHead(res.statusCode || 200, { "Content-Type": "application/json; charset=utf-8" });
      }
      finalizeTrace();
      res.end(JSON.stringify(data));
    };

    res.end = (chunk, encoding, cb) => {
      finalizeTrace();
      return origEnd(chunk, encoding, cb);
    };

    if (!breaker.canExecute()) {
      metrics.recordBreakerReject();
      res.statusCode = 503;
      return res.json({
        fallback: true,
        fault: "circuit_open",
        reply: "Circuit breaker is OPEN. Failing fast to protect upstream.",
        requestId: reqId,
        breaker: breaker.snapshot()
      });
    }

    const fault = chaos.snapshot();
    if (fault.delayMs > 0) {
      await sleep(fault.delayMs);
    }

    if (fault.faultMode === "force_503") {
      breaker.recordFailure();
      res.statusCode = 503;
      return res.json({
        fallback: true,
        fault: fault.id,
        reply: `[${fault.label}] Upstream fault active. Playbook: ${fault.mitigation}`,
        requestId: reqId,
        breaker: breaker.snapshot()
      });
    }

    if (fault.faultMode === "throttle_429" && Math.random() < fault.errorRate) {
      breaker.recordFailure();
      res.statusCode = 429;
      return res.json({
        fallback: true,
        fault: fault.id,
        reply: `[${fault.label}] Shed by perimeter limiter. Playbook: ${fault.mitigation}`,
        requestId: reqId,
        breaker: breaker.snapshot()
      });
    }

    try {
      await handler(req, res);
      if ((res.statusCode || 200) >= 500) {
        breaker.recordFailure();
      } else {
        breaker.recordSuccess();
      }
    } catch (err) {
      breaker.recordFailure();
      if (!res.headersSent) {
        res.statusCode = 502;
        res.json({ error: "Upstream handler failed", requestId: reqId });
      }
    }
    return;
  }

  const safeRel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.resolve(root, safeRel);
  if (!filePath.startsWith(root + path.sep) && filePath !== path.join(root, "index.html")) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}).listen(PORT, () => {
  console.log(`Aegis Core running on http://localhost:${PORT}`);
});