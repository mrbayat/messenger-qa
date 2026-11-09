import {
  integer,
  number,
  required,
  scenarioInteger,
  scenarioNumber,
  scenarioString,
} from './env.js';

function acceptanceCount(throughput, windowSeconds) {
  return Math.round(throughput * windowSeconds);
}

export function buildOptions(id) {
  const model = scenarioString(id, 'MODEL');
  const p95 = scenarioInteger(id, 'P95_MS');
  const p99 = scenarioInteger(id, 'P99_MS');
  const errorRate = scenarioNumber(id, 'ERROR_RATE');
  const throughput = scenarioNumber(id, 'THROUGHPUT');
  const setupTimeout = scenarioString(id, 'SETUP_TIMEOUT');
  const gracefulStop = required('GRACEFUL_STOP');
  const wireCap = integer('WIRE_RPS_CAP');
  const abortRate = number('ERROR_ABORT_RATE');
  const abortDelay = required('ERROR_ABORT_DELAY');

  let scenario;
  let windowSeconds;
  if (model === 'open') {
    const rate = scenarioNumber(id, 'RATE');
    const ramp = scenarioInteger(id, 'RAMP_SECONDS');
    const steady = scenarioInteger(id, 'STEADY_SECONDS');
    const maxInflight = scenarioInteger(id, 'MAX_INFLIGHT');
    const startRate = scenarioNumber(id, 'START_RATE');
    windowSeconds = steady;
    scenario = {
      executor: 'ramping-arrival-rate',
      startRate,
      timeUnit: required('RATE_PERIOD'),
      preAllocatedVUs: maxInflight,
      maxVUs: maxInflight,
      stages: [
        { duration: `${ramp}s`, target: rate },
        { duration: `${steady}s`, target: rate },
      ],
      gracefulStop,
    };
  } else if (model === 'closed') {
    const vus = scenarioInteger(id, 'VUS');
    const ramp = scenarioInteger(id, 'RAMP_SECONDS');
    const steady = scenarioInteger(id, 'STEADY_SECONDS');
    const startVUs = scenarioInteger(id, 'START_VUS');
    windowSeconds = steady;
    scenario = {
      executor: 'ramping-vus',
      startVUs,
      stages: [
        { duration: `${ramp}s`, target: vus },
        { duration: `${steady}s`, target: vus },
      ],
      gracefulRampDown: required('GRACEFUL_RAMP_DOWN'),
      gracefulStop,
    };
  } else if (model === 'wave') {
    const waves = scenarioInteger(id, 'WAVE_COUNT');
    const width = scenarioInteger(id, 'WAVE_WIDTH');
    const unit = scenarioString(id, 'THROUGHPUT_UNIT');
    const planned = unit === 'response' ? waves * width : waves;
    windowSeconds = planned / throughput;
    scenario = {
      executor: 'shared-iterations',
      vus: 1,
      iterations: waves,
      maxDuration: `${Math.ceil(windowSeconds)}s`,
      gracefulStop,
    };
  } else {
    throw new Error(`MODEL برای ${id} باید open یا closed یا wave باشد`);
  }

  const minCount = acceptanceCount(throughput, windowSeconds);
  return {
    scenarios: { load: scenario },
    setupTimeout,
    summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
    thresholds: {
      'work_latency{phase:steady}': [`p(95)<${p95}`, `p(99)<${p99}`],
      'work_failed{phase:steady}': [`rate<${errorRate}`],
      'work_ok{phase:steady}': [`count>=${minCount}`],
      work_failed: [{ threshold: `rate<${abortRate}`, abortOnFail: true, delayAbortEval: abortDelay }],
      wire_calls: [{ threshold: `rate<${wireCap}`, abortOnFail: true }],
      correctness_failed: ['count<1'],
    },
  };
}
