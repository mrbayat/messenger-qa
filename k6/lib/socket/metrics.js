import { Counter, Rate, Trend } from 'k6/metrics';

// استخر کاربر شاخص‌های خودش را دارد، چون هر کار یک کاربر است و همهٔ کارها، نه فقط steady، شمرده می‌شوند.
export const poolOk = new Counter('pool_ok');
export const poolFailed = new Rate('pool_failed');
export const poolTimeout = new Counter('pool_timeout');
export const poolFlowLatency = new Trend('pool_flow_latency', true);
export const poolStepLatency = new Trend('pool_step_latency', true);

export function recordStep(step, latencyMs) {
  poolStepLatency.add(latencyMs, { step });
}

export function recordSuccess(flowMs) {
  poolFlowLatency.add(flowMs);
  poolFailed.add(false);
  poolOk.add(1);
}

export function recordFailure(step, timedOut) {
  poolFailed.add(true, { step });
  if (timedOut) {
    poolTimeout.add(1, { step });
  }
}
