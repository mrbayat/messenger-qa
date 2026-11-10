import { scenarioInteger } from '../runtime/env.js';
import { invoke, invokeAll, okStatus, timedOut } from '../clients/grpc.js';
import { arrivalIndex, vuIndex } from '../runtime/phase.js';
import {
  closedItem,
  finish,
  finishWave,
  gap,
  loopStep,
  think,
  vus,
  waveItem,
} from '../runtime/iteration.js';
import { pushToken } from './ids.js';
import { SAVE_PUSH_TOKEN } from './methods.js';
import { mobileSessions } from './sessions.js';

function body(major, minor) {
  return { pushToken: pushToken(major, minor), platform: 'ANDROID' };
}

export function prepare(id) {
  return { items: mobileSessions(vus(id)) };
}

export function load(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(SAVE_PUSH_TOKEN, body(vuIndex(), loopStep(id)), item.session, true);
  finish(id, result.latencyMs, okStatus(result.res), timedOut(result));
  think(id);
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
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    bodies.push(body(arrivalIndex(), member));
  }
  const outcomes = await invokeAll(SAVE_PUSH_TOKEN, bodies, item.session);
  const results = outcomes.map((result) => ({
    latencyMs: result.latencyMs,
    timedOut: timedOut(result),
    ok: okStatus(result.res),
  }));
  finishWave(id, results);
  gap(id);
}
