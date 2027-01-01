// lib/circuit-breaker.mjs
export class CircuitBreaker {
  constructor({
    failureThreshold = 3,
    cooldownMs = 10_000,
    halfOpenMaxCalls = 1,
    now = () => Date.now(),
  } = {}) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
    this.halfOpenMaxCalls = halfOpenMaxCalls;
    this.now = now;

    this.state = 'CLOSED'; // CLOSED | OPEN | HALF_OPEN
    this.failureCount = 0;
    this.openedAt = null;
    this.halfOpenInFlight = 0;
    this.totalTransitions = 0;
  }

  canExecute() {
    if (this.state === 'CLOSED') return true;

    if (this.state === 'OPEN') {
      if (this.now() - this.openedAt >= this.cooldownMs) {
        this.#transition('HALF_OPEN');
        this.halfOpenInFlight = 1;
        return true;
      }
      return false;
    }

    // HALF_OPEN: allow limited probe calls
    if (this.halfOpenInFlight < this.halfOpenMaxCalls) {
      this.halfOpenInFlight += 1;
      return true;
    }
    return false;
  }

  recordSuccess() {
    this.failureCount = 0;
    if (this.state === 'HALF_OPEN') {
      this.halfOpenInFlight = 0;
      this.#transition('CLOSED');
    }
  }

  recordFailure() {
    this.failureCount += 1;
    if (this.state === 'HALF_OPEN') {
      this.halfOpenInFlight = 0;
      this.openedAt = this.now();
      this.#transition('OPEN');
      return;
    }
    if (this.state === 'CLOSED' && this.failureCount >= this.failureThreshold) {
      this.openedAt = this.now();
      this.#transition('OPEN');
    }
  }

  snapshot() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      openedAt: this.openedAt,
      totalTransitions: this.totalTransitions,
    };
  }

  #transition(nextState) {
    if (this.state !== nextState) {
      this.state = nextState;
      this.totalTransitions += 1;
    }
  }
}