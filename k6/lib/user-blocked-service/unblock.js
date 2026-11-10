import { scenarioInteger } from '../runtime/env.js';
import { invoke, invokeAll, okStatus, requireOk, timedOut } from '../clients/grpc.js';
import { arrivalIndex } from '../runtime/phase.js';
import { finish, finishWave, gap, openItem, population, waveItem } from '../runtime/iteration.js';
import { targetId } from './ids.js';
import { BLOCK_USER, UNBLOCK_USER } from './methods.js';
import { mobileSessions } from './sessions.js';

function unblockedFlag(res) {
  return Boolean(res && res.message && res.message.alreadyUnblocked === true);
}

export function prepareLoad(id) {
  const items = mobileSessions(population(id));
  for (let index = 0; index < items.length; index += 1) {
    const blockedId = targetId('unb', index, 0);
    items[index].blockedId = blockedId;
    requireOk(invoke(BLOCK_USER, { blockedId }, items[index].session, false), `رفع آماده ${index}`);
  }
  return { items };
}

export function load(id, data) {
  const item = openItem(id, data);
  if (!item) {
    return;
  }
  const result = invoke(UNBLOCK_USER, { blockedId: item.blockedId }, item.session, true);
  const ok = okStatus(result.res) && !unblockedFlag(result.res);
  finish(id, result.latencyMs, ok, timedOut(result));
}

export function prepareStress(id) {
  const items = mobileSessions(scenarioInteger(id, 'WAVE_COUNT'));
  for (let index = 0; index < items.length; index += 1) {
    const blockedId = targetId('uwave', index, 0);
    items[index].blockedId = blockedId;
    requireOk(invoke(BLOCK_USER, { blockedId }, items[index].session, false), `موج رفع ${index}`);
  }
  return { items };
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
    bodies.push({ blockedId: item.blockedId });
  }
  const outcomes = await invokeAll(UNBLOCK_USER, bodies, item.session);
  const removed = outcomes.filter((result) => okStatus(result.res) && !unblockedFlag(result.res)).length;
  const already = outcomes.filter((result) => okStatus(result.res) && unblockedFlag(result.res)).length;
  const pattern = outcomes.length === width && removed === 1 && already === width - 1;
  const results = outcomes.map((result) => ({
    latencyMs: result.latencyMs,
    timedOut: timedOut(result),
    ok: pattern,
  }));
  finishWave(id, results);
  gap(id);
}
