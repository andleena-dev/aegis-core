const PLAYBOOKS = {
  latency_spike: {
    id: 'latency_spike',
    label: 'Tail Latency Spike',
    faultMode: 'inject_delay_ms',
    defaultDelayMs: 1800,
    errorRate: 0,
    mitigation: 'Cap worker concurrency, enable hedged reads, shift non-critical traffic to fallback.'
  },
  upstream_503: {
    id: 'upstream_503',
    label: 'Upstream 503 Outage',
    faultMode: 'force_503',
    defaultDelayMs: 120,
    errorRate: 1,
    mitigation: 'Trip circuit breaker early, serve degraded stage runbooks, drain retry queues.'
  },
  burst_flood: {
    id: 'burst_flood',
    label: 'L7 Burst Flood',
    faultMode: 'throttle_429',
    defaultDelayMs: 60,
    errorRate: 0.65,
    mitigation: 'Enforce per-tenant token bucket, shed unauthenticated probes at perimeter.'
  },
  clear: {
    id: 'clear',
    label: 'Nominal State',
    faultMode: 'none',
    defaultDelayMs: 0,
    errorRate: 0,
    mitigation: 'Keep breaker in CLOSED state and resume normal SSE streaming.'
  }
};

export class ChaosController {
  constructor() {
    this.active = { ...PLAYBOOKS.clear, updatedAt: new Date().toISOString() };
  }

  setProfile(profileId, delayMs) {
    const base = PLAYBOOKS[profileId] || PLAYBOOKS.clear;
    const resolvedDelay =
      typeof delayMs === 'number' && Number.isFinite(delayMs)
        ? Math.max(0, Math.min(10000, Math.round(delayMs)))
        : base.defaultDelayMs;

    this.active = {
      ...base,
      delayMs: resolvedDelay,
      updatedAt: new Date().toISOString()
    };
    return this.snapshot();
  }

  snapshot() {
    return { ...this.active };
  }
}

export function listPlaybooks() {
  return Object.values(PLAYBOOKS);
}