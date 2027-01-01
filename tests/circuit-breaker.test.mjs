// tests/circuit-breaker.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreaker } from '../lib/circuit-breaker.mjs';

test('opens after reaching failure threshold and recovers via HALF_OPEN', () => {
  let clock = 1_000;
  const breaker = new CircuitBreaker({
    failureThreshold: 3,
    cooldownMs: 5_000,
    now: () => clock,
  });

  assert.equal(breaker.snapshot().state, 'CLOSED');
  assert.equal(breaker.canExecute(), true);

  breaker.recordFailure();
  breaker.recordFailure();
  assert.equal(breaker.snapshot().state, 'CLOSED');

  breaker.recordFailure();
  assert.equal(breaker.snapshot().state, 'OPEN');
  assert.equal(breaker.canExecute(), false);

  // Advance clock past cooldown
  clock += 5_001;
  assert.equal(breaker.canExecute(), true);
  assert.equal(breaker.snapshot().state, 'HALF_OPEN');

  // Probe succeeds -> back to CLOSED
  breaker.recordSuccess();
  assert.equal(breaker.snapshot().state, 'CLOSED');
  assert.equal(breaker.snapshot().failureCount, 0);
});

test('re-opens immediately if probe fails in HALF_OPEN', () => {
  let clock = 0;
  const breaker = new CircuitBreaker({
    failureThreshold: 1,
    cooldownMs: 1_000,
    now: () => clock,
  });

  breaker.recordFailure();
  assert.equal(breaker.snapshot().state, 'OPEN');

  clock = 1_500;
  assert.equal(breaker.canExecute(), true);
  assert.equal(breaker.snapshot().state, 'HALF_OPEN');

  breaker.recordFailure();
  assert.equal(breaker.snapshot().state, 'OPEN');
});