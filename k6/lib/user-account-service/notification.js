import { scenarioInteger } from '../runtime/env.js';
import { invoke, invokeAll, okStatus, requireOk, timedOut } from '../clients/grpc.js';
import { closedItem, finish, finishWave, gap, loopStep, think, vus, waveItem } from '../runtime/iteration.js';
import { sameNotification } from './fields.js';
import { GET_NOTIFICATION, UPDATE_NOTIFICATION } from './methods.js';
import { mobileSessions } from './sessions.js';
import { notificationEnabled } from './text.js';
import { waitUntil } from './witness.js';

const READ_ENABLED = false;

export function prepareRead(id) {
  const items = mobileSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    requireOk(
      invoke(UPDATE_NOTIFICATION, { pushNotificationsEnabled: READ_ENABLED }, items[index].session, false),
      `اعلان ${index}`,
    );
    waitUntil(
      GET_NOTIFICATION,
      {},
      items[index].session,
      (message) => sameNotification(message, READ_ENABLED),
      `اعلان ${index}`,
    );
  }
  return { items };
}

export function loadRead(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(GET_NOTIFICATION, {}, item.session, true);
  const message = result.res ? result.res.message : null;
  finish(
    id,
    result.latencyMs,
    okStatus(result.res) && sameNotification(message, READ_ENABLED),
    timedOut(result),
  );
  think(id);
}

export function prepareWrite(id) {
  return { items: mobileSessions(vus(id)) };
}

export function loadWrite(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const enabled = notificationEnabled(loopStep(id));
  const result = invoke(UPDATE_NOTIFICATION, { pushNotificationsEnabled: enabled }, item.session, true);
  finish(id, result.latencyMs, okStatus(result.res), timedOut(result));
  think(id);
}

export function prepareStress(id) {
  return { items: mobileSessions(scenarioInteger(id, 'WAVE_COUNT')) };
}

export async function stressWrite(id, data) {
  const item = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  if (!item) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    bodies.push({ pushNotificationsEnabled: notificationEnabled(member) });
  }
  const outcomes = await invokeAll(UPDATE_NOTIFICATION, bodies, item.session);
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
