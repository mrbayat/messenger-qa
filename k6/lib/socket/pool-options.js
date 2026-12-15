import { integer, number, required, scenarioInteger, scenarioNumber, scenarioString } from '../runtime/env.js';

// اجرای استخر تعداد مشخصی کار دارد، نه پنجرهٔ زمانی. نرخ ورود open است و
// مدت steady از تعداد کار حساب می‌شود. کار اضافهٔ arrival-rate در iteration رد می‌شود.
export function poolOptions(id, count, steps) {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`${id}: تعداد کار باید حداقل ۱ باشد`);
  }
  const rate = scenarioNumber(id, 'RATE');
  const configuredRamp = scenarioInteger(id, 'RAMP_SECONDS');
  const maxInflight = scenarioInteger(id, 'MAX_INFLIGHT');
  const errorRate = scenarioNumber(id, 'ERROR_RATE');
  if (rate <= 0) {
    throw new Error(`${id}: RATE باید مثبت باشد`);
  }
  const ramp = count >= rate * configuredRamp ? configuredRamp : 0;
  const rampStarts = Math.floor((rate * ramp) / 2);
  const steady = Math.max(1, Math.ceil((count - rampStarts) / rate)) + 2;

  const stages = [];
  if (ramp > 0) {
    stages.push({ duration: `${ramp}s`, target: rate });
  }
  stages.push({ duration: `${steady}s`, target: rate });

  const thresholds = {
    pool_failed: [
      `rate<${errorRate}`,
      { threshold: `rate<${number('ERROR_ABORT_RATE')}`, abortOnFail: true, delayAbortEval: required('ERROR_ABORT_DELAY') },
    ],
    wire_calls: [{ threshold: `rate<${integer('WIRE_RPS_CAP')}`, abortOnFail: true }],
    correctness_failed: ['count<1'],
  };
  for (const step of steps) {
    const key = step.toUpperCase();
    thresholds[`pool_step_latency{step:${step}}`] = [
      `p(95)<${scenarioInteger(id, `${key}_P95_MS`)}`,
      `p(99)<${scenarioInteger(id, `${key}_P99_MS`)}`,
    ];
  }

  return {
    scenarios: {
      pool: {
        executor: 'ramping-arrival-rate',
        startRate: ramp > 0 ? 0 : rate,
        timeUnit: required('RATE_PERIOD'),
        preAllocatedVUs: maxInflight,
        maxVUs: maxInflight,
        stages,
        gracefulStop: required('GRACEFUL_STOP'),
      },
    },
    setupTimeout: scenarioString(id, 'SETUP_TIMEOUT'),
    summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
    thresholds,
  };
}

export function poolSummary(id, data) {
  const lines = [id];
  const metrics = data.metrics || {};
  const ok = metrics.pool_ok ? metrics.pool_ok.values.count : 0;
  const dropped = metrics.dropped_iterations ? metrics.dropped_iterations.values.count : 0;
  lines.push(`کاربر موفق: ${ok}`);
  if (dropped > 0) {
    lines.push(`کار شروع‌نشده (dropped): ${dropped}. MAX_INFLIGHT را بررسی کنید`);
  }
  for (const name of Object.keys(metrics).sort()) {
    const thresholds = metrics[name].thresholds || {};
    for (const label of Object.keys(thresholds)) {
      lines.push(`${thresholds[label].ok ? 'قبول' : 'رد'} ${name} ${label}`);
    }
  }
  const text = `${lines.join('\n')}\n`;
  return {
    stdout: text,
    [`${required('SUMMARY_DIR')}/${id}.json`]: JSON.stringify(data, null, 2),
  };
}
