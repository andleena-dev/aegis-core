import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), 'data');
const ledgerFile = path.join(dataDir, 'traces.json');
const MAX_RECORDS = 200;

function ensureStorage() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(ledgerFile)) {
    fs.writeFileSync(ledgerFile, JSON.stringify([], null, 2), 'utf8');
  }
}

export function loadTraces() {
  try {
    ensureStorage();
    const raw = fs.readFileSync(ledgerFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECORDS) : [];
  } catch {
    return [];
  }
}

export function appendTrace(entry) {
  try {
    const current = loadTraces();
    current.unshift(entry);
    if (current.length > MAX_RECORDS) {
      current.length = MAX_RECORDS;
    }
    fs.writeFileSync(ledgerFile, JSON.stringify(current, null, 2), 'utf8');
    return current;
  } catch {
    return [];
  }
}

export function summarizeTraces(traces) {
  if (!Array.isArray(traces) || traces.length === 0) {
    return {
      total: 0,
      errorRatePct: 0,
      avgDurationMs: 0,
      p95DurationMs: 0
    };
  }

  const durations = traces
    .map((t) => Number(t.durationMs))
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);

  const errors = traces.filter((t) => Number(t.status) >= 400).length;
  const sum = durations.reduce((acc, n) => acc + n, 0);
  const p95Idx = durations.length ? Math.min(durations.length - 1, Math.floor(durations.length * 0.95)) : 0;

  return {
    total: traces.length,
    errorRatePct: Number(((errors / traces.length) * 100).toFixed(1)),
    avgDurationMs: durations.length ? Math.round(sum / durations.length) : 0,
    p95DurationMs: durations.length ? durations[p95Idx] : 0
  };
}