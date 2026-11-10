import { scenarioInteger } from '../runtime/env.js';
import { invoke, invokeAll, okStatus, requireOk, timedOut } from '../clients/grpc.js';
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
import { targetId } from './ids.js';
import { BLOCK_USER } from './methods.js';
import { mobileSessions } from './sessions.js';

export function prepareLoad(id) {
  return { items: mobileSessions(vus(id)) };
}

export function loadNew(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const blockedId = targetId('blk', vuIndex(), loopStep(id));
  const result = invoke(BLOCK_USER, { blockedId }, item.session, true);
  finish(id, result.latencyMs, okStatus(result.res), timedOut(result));
  think(id);
}

export function prepareSame(id) {
  const items = mobileSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    const blockedId = targetId('pair', index, 0);
    items[index].blockedId = blockedId;
    requireOk(invoke(BLOCK_USER, { blockedId }, items[index].session, false), `مسدودیت آماده ${index}`);
  }
  return { items };
}

export function loadSame(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(BLOCK_USER, { blockedId: item.blockedId }, item.session, true);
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
  const blockedId = targetId('bwave', arrivalIndex(), 0);
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    bodies.push({ blockedId });
  }
  const outcomes = await invokeAll(BLOCK_USER, bodies, item.session);
  const results = outcomes.map((result) => ({
    latencyMs: result.latencyMs,
    timedOut: timedOut(result),
    ok: okStatus(result.res),
  }));
  finishWave(id, results);
  gap(id);
}
