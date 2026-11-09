import { sleep } from 'k6';
import { integer, number, required, scenarioInteger, scenarioNumber, scenarioString } from './env.js';
import { recordAttempt, recordCorrectness, recordLatency, recordOutcome } from './metrics.js';
import { arrivalIndex, iterationStartedInSteady, vuIndex, vuIteration } from './phase.js';
import { abortWave } from './scenario.js';

export function think(id) {
  const seconds = scenarioNumber(id, 'THINK_SECONDS');
  if (seconds > 0) {
    sleep(seconds);
  }
}

export function gap(id) {
  const seconds = scenarioInteger(id, 'WAVE_GAP_SECONDS');
  if (seconds > 0) {
    sleep(seconds);
  }
}

export function population(id) {
  return scenarioInteger(id, 'POPULATION');
}

export function vus(id) {
  return scenarioInteger(id, 'VUS');
}

export function steadyNow(id) {
  return iterationStartedInSteady(id);
}

export function openItem(id, data) {
  const index = arrivalIndex();
  if (!data.items || index < 0 || index >= data.items.length) {
    recordAttempt(steadyNow(id), 0, false, false);
    return null;
  }
  return data.items[index];
}

export function closedItem(data) {
  const index = vuIndex();
  if (!data.items || index < 0 || index >= data.items.length) {
    return null;
  }
  return data.items[index];
}

export function waveItem(data) {
  const index = arrivalIndex();
  if (!data.items || index < 0 || index >= data.items.length) {
    return null;
  }
  return data.items[index];
}

export function durationOf(res) {
  if (res && res.timings && typeof res.timings.duration === 'number') {
    return res.timings.duration;
  }
  return 0;
}

export function finish(id, latencyMs, ok, timedOut) {
  recordAttempt(steadyNow(id), latencyMs, ok, Boolean(timedOut));
}

export function finishWave(id, results) {
  const unit = scenarioString(id, 'THROUGHPUT_UNIT');
  const steady = steadyNow(id);
  let timedOut = false;
  let failed = 0;
  for (const result of results) {
    recordLatency(steady, result.latencyMs);
    if (result.timedOut) {
      timedOut = true;
    }
    if (!result.ok) {
      failed += 1;
    }
    if (unit === 'response') {
      recordOutcome(steady, result.ok, result.timedOut);
    }
  }
  const patternOk = failed === 0;
  if (unit === 'wave') {
    recordOutcome(steady, patternOk, timedOut);
  }
  if (results.length > 0 && failed / results.length >= number('ERROR_ABORT_RATE')) {
    abortWave('نرخ خطای موج به آستانه توقف رسید');
  }
  if (unit === 'wave' && !patternOk) {
    abortWave('الگوی موج برقرار نشد');
  }
}

export function noteCorrectness(failed) {
  recordCorrectness(failed);
}

export function loopStep(id) {
  return vuIteration();
}

export function mobileOs() {
  return required('MOBILE_OS');
}

export function stride() {
  return integer('KEY_STRIDE');
}
