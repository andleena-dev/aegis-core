// tests/metrics.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MetricsRegistry } from '../lib/metrics.mjs';

test('formats Prometheus metrics and circuit breaker gauge', () => {
  const registry = new MetricsRegistry();
  registry.recordRequest('GET', '/healthz', 200);
  registry.recordRequest('GET', '/healthz', 200);
  registry.recordBreakerReject();

  const output = registry.toPrometheus({ state: 'OPEN' });

  assert.match(output, /aegis_http_requests_total\{method="GET",route="\/healthz",status="200"\} 2/);
  assert.match(output, /aegis_circuit_breaker_rejects_total 1/);
  assert.match(output, /aegis_circuit_breaker_state 2/);
});