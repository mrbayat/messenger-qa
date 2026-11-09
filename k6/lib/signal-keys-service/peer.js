import { scenarioInteger } from '../runtime/env.js';
import { loginMobile } from '../session/auth.js';
import { bearer, bodyJson, get, resetJar, timedOut } from '../clients/http.js';
import { phone } from '../session/ids.js';
import { registerDevice } from '../signal/device.js';
import { closedItem, durationOf, finish, mobileOs, stride, think, vus } from '../runtime/iteration.js';

export function prepare(id) {
  const count = vus(id);
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const target = loginMobile(phone(index));
    const seed = index * stride();
    registerDevice(target, mobileOs(), {
      registration: seed + 1,
      signed: seed,
      opkStart: seed + 2,
      opkCount,
    });
    const caller = loginMobile(phone(count + index));
    items.push({ caller, userId: target.userId, deviceId: target.deviceId });
  }
  return { items };
}

export function read(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  resetJar();
  const path = `/api/signal/v1/keys/${encodeURIComponent(item.userId)}/${encodeURIComponent(item.deviceId)}`;
  const res = get(path, bearer(item.caller), true);
  const body = bodyJson(res);
  const payload = body && body.data;
  const ok = Boolean(res) && res.status === 200 && payload && payload.registrationId !== undefined && payload.identityPublicKey && payload.signedPreKey && !Object.prototype.hasOwnProperty.call(payload, 'oneTimePreKeys');
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}
