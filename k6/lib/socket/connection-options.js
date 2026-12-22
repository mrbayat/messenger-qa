import { integer, number, required, scenarioInteger, scenarioNumber, scenarioString } from '../runtime/env.js';

// گزینه‌های k6 برای نگه‌داشتن اتصال. مدل closed: هر VU یک اتصال پایدار است.
// ramp خطی با نرخ CONNECT_RATE اتصال تازه در ثانیه، سپس steady با همهٔ اتصال‌ها.
export function connectionOptions(id, plan) {
  const errorRate = scenarioNumber(id, 'ERROR_RATE');
  const latency = (key) => [
    `p(95)<${scenarioInteger(id, `${key}_P95_MS`)}`,
    `p(99)<${scenarioInteger(id, `${key}_P99_MS`)}`,
  ];
  // کف اتصال برقرارشده: همهٔ VUها منهای سهم خطای مجاز.
  const minEstablished = Math.ceil(plan.vus * (1 - errorRate));
  return {
    scenarios: {
      connections: {
        executor: 'ramping-vus',
        startVUs: 0,
        stages: [
          { duration: `${plan.rampSeconds}s`, target: plan.vus },
          { duration: `${plan.steadySeconds}s`, target: plan.vus },
        ],
        gracefulRampDown: required('GRACEFUL_STOP'),
        gracefulStop: required('GRACEFUL_STOP'),
      },
    },
    setupTimeout: scenarioString(id, 'SETUP_TIMEOUT'),
    summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
    thresholds: {
      socket_connect_failed: [
        `rate<${errorRate}`,
        { threshold: `rate<${number('ERROR_ABORT_RATE')}`, abortOnFail: true, delayAbortEval: required('ERROR_ABORT_DELAY') },
      ],
      socket_established: [`count>=${minEstablished}`],
      socket_connect_latency: latency('CONNECT'),
      socket_identify_failed: [`rate<${errorRate}`],
      socket_identify_latency: latency('IDENTIFY'),
      socket_heartbeat_failed: [`rate<${errorRate}`],
      socket_heartbeat_latency: latency('HEARTBEAT'),
      socket_dropped: [`rate<${errorRate}`],
      wire_calls: [{ threshold: `rate<${integer('WIRE_RPS_CAP')}`, abortOnFail: true }],
      correctness_failed: ['count<1'],
    },
  };
}

export function connectionSummary(id, plan, data) {
  const metrics = data.metrics || {};
  const value = (name, key) => (metrics[name] && metrics[name].values ? metrics[name].values[key] : 0) || 0;
  const lines = [
    id,
    `اتصال هدف: ${plan.vus}  ramp: ${plan.rampSeconds}s  steady: ${plan.steadySeconds}s  heartbeat: ${plan.minBeat}..${plan.maxBeat}s`,
    `اتصال برقرارشده: ${value('socket_established', 'count')}  بسته‌شدهٔ تمیز: ${value('socket_closed_clean', 'count')}  اتصال دوباره: ${value('socket_reconnects', 'count')}`,
    `heartbeat فرستاده‌شده: ${value('socket_heartbeats_sent', 'count')}  ناموفق: ${value('socket_heartbeat_failed', 'passes')}  pong موتور: ${value('socket_engine_pongs', 'count')}`,
    `اتصال افتاده: ${value('socket_dropped', 'passes')}  اتصال ناموفق: ${value('socket_connect_failed', 'passes')}`,
    `رویداد خطا یا هشدار سرور: ${value('socket_server_events', 'count')} (برچسب event در فایل JSON)`,
  ];
  for (const name of Object.keys(metrics).sort()) {
    const thresholds = metrics[name].thresholds || {};
    for (const label of Object.keys(thresholds)) {
      lines.push(`${thresholds[label].ok ? 'قبول' : 'رد'} ${name} ${label}`);
    }
  }
  return {
    stdout: `${lines.join('\n')}\n`,
    [`${required('SUMMARY_DIR')}/${id}.json`]: JSON.stringify(data, null, 2),
  };
}
