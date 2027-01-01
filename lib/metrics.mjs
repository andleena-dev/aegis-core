// lib/metrics.mjs
export class MetricsRegistry {
  constructor() {
    this.requestsTotal = new Map(); // key: `${method}|${route}|${status}` -> count
    this.breakerRejectsTotal = 0;
  }

  recordRequest(method, route, status) {
    const key = `${method}|${route}|${status}`;
    this.requestsTotal.set(key, (this.requestsTotal.get(key) ?? 0) + 1);
  }

  recordBreakerReject() {
    this.breakerRejectsTotal += 1;
  }

  toPrometheus(breakerSnapshot) {
    const lines = [
      '# HELP aegis_http_requests_total Total HTTP requests observed by Aegis Core.',
      '# TYPE aegis_http_requests_total counter',
    ];

    for (const [key, count] of this.requestsTotal.entries()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `aegis_http_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`
      );
    }

    lines.push(
      '# HELP aegis_circuit_breaker_rejects_total Total calls rejected while circuit is OPEN.',
      '# TYPE aegis_circuit_breaker_rejects_total counter',
      `aegis_circuit_breaker_rejects_total ${this.breakerRejectsTotal}`,
      '# HELP aegis_circuit_breaker_state Current breaker state (0=CLOSED, 1=HALF_OPEN, 2=OPEN).',
      '# TYPE aegis_circuit_breaker_state gauge',
      `aegis_circuit_breaker_state ${stateToCode(breakerSnapshot.state)}`
    );

    return `${lines.join('\n')}\n`;
  }
}

function stateToCode(state) {
  if (state === 'OPEN') return 2;
  if (state === 'HALF_OPEN') return 1;
  return 0;
}