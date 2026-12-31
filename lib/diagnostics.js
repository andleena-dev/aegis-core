const STAGE_PROFILES = {
  0: {
    name: 'Core Control Plane',
    focus: 'control-loop jitter, lock contention, tail-latency amplification',
    defaultMitigation: 'Isolate hot partitions, cap queue depth, shed non-critical reads.'
  },
  1: {
    name: 'Perimeter Shield',
    focus: 'L7 burst floods, TLS handshake saturation, spoofing anomalies',
    defaultMitigation: 'Enforce edge token buckets, drop malformed payloads early, pin mTLS.'
  },
  2: {
    name: 'Adaptive Limiter',
    focus: 'AIMD concurrency drift, retry storms, starvation under partial outage',
    defaultMitigation: 'Add jittered backoff, bound retry budgets, prioritize critical tenants.'
  },
  3: {
    name: 'Zero-Trust Mesh',
    focus: 'identity rotation races, cross-AZ split-brain, policy evaluation stalls',
    defaultMitigation: 'Cache signed SPIFFE leases with grace windows, fail closed on auth drift.'
  }
};

export class CircuitBreaker {
  constructor({ failureThreshold = 3, cooldownMs = 15000 } = {}) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
    this.failures = 0;
    this.state = 'CLOSED'; // CLOSED | OPEN | HALF_OPEN
    this.openedAt = 0;
  }

  canRequest() {
    if (this.state === 'CLOSED') return true;
    if (this.state === 'OPEN') {
      if (Date.now() - this.openedAt >= this.cooldownMs) {
        this.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess() {
    this.failures = 0;
    this.state = 'CLOSED';
  }

  recordFailure() {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  snapshot() {
    const remainingMs =
      this.state === 'OPEN'
        ? Math.max(0, this.cooldownMs - (Date.now() - this.openedAt))
        : 0;
    return {
      state: this.state,
      failures: this.failures,
      cooldownRemainingMs: remainingMs
    };
  }
}

export function buildDiagnosticContext({ message, stage = 0, hud = {}, breakerState = {} }) {
  const normalizedStage = [0, 1, 2, 3].includes(Number(stage)) ? Number(stage) : 0;
  const profile = STAGE_PROFILES[normalizedStage];
  const cleanMessage = String(message || '').trim().slice(0, 1400);

  const telemetry = {
    layer: hud.layer || profile.name,
    latency: hud.latency || 'n/a',
    rps: hud.rps || 'n/a',
    blocked: hud.blocked || 'n/a'
  };

  const systemPrompt = [
    'You are Aegis Core, a senior-grade autonomous systems-architecture diagnostics engine.',
    'Respond with sharp technical precision: 1) root cause / failure mode, 2) blast radius, 3) concrete mitigation.',
    `Active Stage: ${normalizedStage} (${profile.name}) focusing on ${profile.focus}.`,
    `Telemetry: layer=${telemetry.layer}, p99=${telemetry.latency}, rps=${telemetry.rps}, blocked=${telemetry.blocked}.`,
    `Circuit Breaker: state=${breakerState.state || 'CLOSED'}, failures=${breakerState.failures ?? 0}.`,
    `Baseline Playbook: ${profile.defaultMitigation}`,
    'Never fabricate benchmarks or external numbers not present in telemetry.'
  ].join(' ');

  return {
    stage: normalizedStage,
    profile,
    telemetry,
    cleanMessage,
    systemPrompt
  };
}