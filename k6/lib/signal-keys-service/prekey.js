import { scenarioInteger } from '../runtime/env.js';
import { loginMobile } from '../session/auth.js';
import { batch, bearer, bodyJson, emptyBody, get, post, resetJar, timedOut } from '../clients/http.js';
import { phone } from '../session/ids.js';
import { oneTimePreKeys } from '../signal/keys.js';
import { arrivalIndex } from '../runtime/phase.js';
import { registerDevice, waitForCount } from '../signal/device.js';
import {
  closedItem,
  durationOf,
  finish,
  finishWave,
  gap,
  mobileOs,
  stride,
  think,
  vus,
  waveItem,
} from '../runtime/iteration.js';

function registered(index, opkCount) {
  const session = loginMobile(phone(index));
  const seed = index * stride();
  registerDevice(session, mobileOs(), {
    registration: seed + 1,
    signed: seed,
    opkStart: seed + 2,
    opkCount,
  });
  session.nextSeed = seed + 2 + opkCount;
  return session;
}

export function prepareLoad(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(registered(index, opkCount));
  }
  return { items };
}

export function load(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const count = scenarioInteger(id, 'OPK_COUNT');
  const keys = oneTimePreKeys(session.nextSeed, count);
  session.nextSeed += count;
  resetJar();
  const res = post('/api/signal/v1/keys/prekeys', { oneTimePreKeys: keys }, bearer(session), true);
  const ok = Boolean(res) && res.status === 200 && emptyBody(res);
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

export function prepareCount(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    const session = registered(index, opkCount);
    waitForCount(session, opkCount);
    items.push({ session, expected: opkCount });
  }
  return { items };
}

export function count(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  resetJar();
  const res = get('/api/signal/v1/keys/count', bearer(item.session), true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.count === item.expected;
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

export function prepareStress(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = scenarioInteger(id, 'WAVE_COUNT');
  for (let index = 0; index < count; index += 1) {
    items.push(registered(index, opkCount));
  }
  return { items };
}

export function stress(id, data) {
  const session = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  const opkCount = scenarioInteger(id, 'OPK_COUNT');
  if (!session) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const keys = oneTimePreKeys(session.nextSeed + arrivalIndex() * stride(), opkCount);
  const body = { oneTimePreKeys: keys };
  const responses = batch('POST', '/api/signal/v1/keys/prekeys', new Array(width).fill(body), () => bearer(session));
  const winners = responses.filter((res) => res && res.status === 200 && emptyBody(res)).length;
  const rejected = responses.filter((res) => res && res.status === 500 && emptyBody(res)).length;
  const pattern = winners === 1 && rejected === responses.length - 1 && responses.length === width;
  const results = responses.map((res) => ({
    latencyMs: durationOf(res),
    timedOut: timedOut(res),
    ok: pattern,
  }));
  finishWave(id, results);
  gap(id);
}
