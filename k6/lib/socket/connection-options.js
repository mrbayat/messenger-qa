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
      // group:list:ack باید برای هر IDENTIFY موفق برسد. DEVICE_EVENT_BATCH شرطی است و فقط گزارش می‌شود.
      socket_group_list_failed: [`rate<${errorRate}`],
      socket_group_list_latency: latency('GROUP_LIST'),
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
  const pct = (part, whole) => (whole > 0 ? `${((100 * part) / whole).toFixed(1)}%` : '—');
  const ms = (name, key) => `${Math.round(value(name, key))}ms`;
  const identifySent = value('socket_identify_sent', 'count');
  const identifyAcked = value('socket_identify_acked', 'count');
  const groupList = value('socket_group_list_received', 'count');
  const deviceBatch = value('socket_device_batch_received', 'count');
  const lines = [
    id,
    `اتصال هدف: ${plan.vus}  ramp: ${plan.rampSeconds}s  steady: ${plan.steadySeconds}s  heartbeat: ${plan.minBeat}..${plan.maxBeat}s`,
    `اتصال برقرارشده: ${value('socket_established', 'count')}  بسته‌شدهٔ تمیز: ${value('socket_closed_clean', 'count')}  اتصال دوباره: ${value('socket_reconnects', 'count')}`,
    `heartbeat فرستاده‌شده: ${value('socket_heartbeats_sent', 'count')}  ناموفق: ${value('socket_heartbeat_failed', 'passes')}  pong موتور: ${value('socket_engine_pongs', 'count')}`,
    `اتصال افتاده: ${value('socket_dropped', 'passes')}  اتصال ناموفق: ${value('socket_connect_failed', 'passes')}`,
    `رویداد خطا یا هشدار سرور: ${value('socket_server_events', 'count')} (برچسب event در فایل JSON)`,
    '',
    'IDENTIFY و پیام‌هایی که سرور پس از آن خودش می‌فرستد:',
    `  IDENTIFY فرستاده‌شده: ${identifySent}`,
    `  IDENTIFY_ACK موفق: ${identifyAcked} (${pct(identifyAcked, identifySent)})  p95: ${ms('socket_identify_latency', 'p(95)')}  p99: ${ms('socket_identify_latency', 'p(99)')}`,
    `  group:list:ack دریافت‌شده: ${groupList} از ${identifyAcked} (${pct(groupList, identifyAcked)})  p95: ${ms('socket_group_list_latency', 'p(95)')}  p99: ${ms('socket_group_list_latency', 'p(99)')}`,
    `  DEVICE_EVENT_BATCH دریافت‌شده: ${deviceBatch} از ${identifyAcked} (${pct(deviceBatch, identifyAcked)})  p95: ${ms('socket_device_batch_latency', 'p(95)')}  رویداد دستگاه: ${value('socket_device_batch_events', 'count')}  خطای خواندن: ${value('socket_device_batch_errors', 'count')}`,
    '  DEVICE_EVENT_BATCH فقط وقتی می‌آید که برای دستگاه رویداد ذخیره‌شده باشد؛ آستانه ندارد.',
    '',
  ];
  for (const name of Object.keys(metrics).sort()) {
    const thresholds = metrics[name].thresholds || {};
    for (const label of Object.keys(thresholds)) {
      lines.push(`${thresholds[label].ok ? 'قبول' : 'رد'} ${name} ${label}`);
    }
  }
  const report = `${lines.join('\n')}\n`;
  return {
    stdout: report,
    [`${required('SUMMARY_DIR')}/${id}.report.txt`]: report,
    [`${required('SUMMARY_DIR')}/${id}.json`]: JSON.stringify(data, null, 2),
  };
}
