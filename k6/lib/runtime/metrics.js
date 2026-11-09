import { Counter, Rate, Trend } from 'k6/metrics';

export const workLatency = new Trend('work_latency', true);
export const workOk = new Counter('work_ok');
export const workFailed = new Rate('work_failed');
export const workTimeout = new Counter('work_timeout');
export const wireCalls = new Counter('wire_calls');
export const correctnessFailed = new Counter('correctness_failed');

export function recordLatency(steady, latencyMs) {
  if (steady) {
    workLatency.add(latencyMs, { phase: 'steady' });
  }
}

export function recordOutcome(steady, ok, timedOut) {
  workFailed.add(!ok, { phase: steady ? 'steady' : 'ramp' });
  if (!steady) {
    return;
  }
  if (ok) {
    workOk.add(1, { phase: 'steady' });
  }
  if (timedOut) {
    workTimeout.add(1, { phase: 'steady' });
  }
}

export function recordAttempt(steady, latencyMs, ok, timedOut) {
  recordLatency(steady, latencyMs);
  recordOutcome(steady, ok, timedOut);
}

export function recordCorrectness(failed) {
  if (failed) {
    correctnessFailed.add(1);
  }
}
