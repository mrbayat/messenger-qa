import { scenarioInteger } from '../runtime/env.js';
import { invoke, invokeAll, okStatus, timedOut } from '../clients/grpc.js';
import { arrivalIndex } from '../runtime/phase.js';
import { finish, finishWave, gap, openItem, population, waveItem } from '../runtime/iteration.js';
import { targetId } from './ids.js';
import { REPORT_USER } from './methods.js';
import { mobileSessions } from './sessions.js';

export function prepareLoad(id) {
  return { items: mobileSessions(population(id)) };
}

export function load(id, data) {
  const item = openItem(id, data);
  if (!item) {
    return;
  }
  const reportedUserId = targetId('rpt', arrivalIndex(), 0);
  const result = invoke(REPORT_USER, { reportedUserId }, item.session, true);
  finish(id, result.latencyMs, okStatus(result.res), timedOut(result));
}

export function prepareStress(id) {
  return { items: mobileSessions(scenarioInteger(id, 'WAVE_COUNT')) };
}

export async function stress(id, data) {
  const item = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  if (!item) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const reportedUserId = targetId('rwave', arrivalIndex(), 0);
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    bodies.push({ reportedUserId });
  }
  const outcomes = await invokeAll(REPORT_USER, bodies, item.session);
  const results = outcomes.map((result) => ({
    latencyMs: result.latencyMs,
    timedOut: timedOut(result),
    ok: okStatus(result.res),
  }));
  finishWave(id, results);
  gap(id);
}
