import { scenarioInteger } from '../env.js';
import { loginMobile } from '../auth.js';
import { bearer, bodyJson, put, resetJar, timedOut } from '../http.js';
import { displayName, phone } from '../ids.js';
import { registerDevice } from '../signal.js';
import { vuIndex } from '../phase.js';
import { closedItem, durationOf, finish, loopStep, mobileOs, stride, think, vus } from '../runtime.js';

export function prepare(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    const session = loginMobile(phone(index));
    const seed = index * stride();
    registerDevice(session, mobileOs(), {
      registration: seed + 1,
      signed: seed,
      opkStart: seed + 2,
      opkCount: scenarioInteger(id, 'PREP_OPK_COUNT'),
    });
    items.push(session);
  }
  return { items };
}

export function rename(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const name = displayName(vuIndex(), loopStep(id));
  resetJar();
  const res = put('/api/signal/v1/devices/display-name', { deviceId: session.deviceId, displayName: name }, bearer(session), true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.deviceId === session.deviceId && body.displayName === name;
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}
