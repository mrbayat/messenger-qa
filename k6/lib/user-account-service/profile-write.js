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
import { UPDATE_BIO, UPDATE_DISPLAY_NAME } from './methods.js';
import { mobileSessions } from './sessions.js';
import { bioText, displayName } from './text.js';

export function prepare(id) {
  return { items: mobileSessions(vus(id)) };
}

export function prepareStress(id) {
  return { items: mobileSessions(scenarioInteger(id, 'WAVE_COUNT')) };
}

function one(id, item, method, body) {
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(method, body, item.session, true);
  finish(id, result.latencyMs, okStatus(result.res), timedOut(result));
  think(id);
}

export function loadName(id, data) {
  const item = closedItem(data);
  one(id, item, UPDATE_DISPLAY_NAME, item && { displayName: displayName(vuIndex(), loopStep(id)) });
}

export function loadBio(id, data) {
  const item = closedItem(data);
  one(id, item, UPDATE_BIO, item && { bio: bioText(vuIndex(), loopStep(id)) });
}

export async function stressName(id, data) {
  const item = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  if (!item) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    bodies.push({ displayName: displayName(arrivalIndex(), member) });
  }
  const outcomes = await invokeAll(UPDATE_DISPLAY_NAME, bodies, item.session);
  finishWave(
    id,
    outcomes.map((result) => ({
      latencyMs: result.latencyMs,
      timedOut: timedOut(result),
      ok: okStatus(result.res),
    })),
  );
  gap(id);
}
