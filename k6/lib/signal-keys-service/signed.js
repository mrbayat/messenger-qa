import { scenarioInteger } from '../runtime/env.js';
import { loginMobile } from '../session/auth.js';
import { batch, bearer, bodyJson, emptyBody, put, resetJar, timedOut } from '../clients/http.js';
import { phone } from '../session/ids.js';
import { signedPreKey } from '../signal/keys.js';
import { arrivalIndex } from '../runtime/phase.js';
import { registerDevice } from '../signal/device.js';
import {
  durationOf,
  finish,
  finishWave,
  gap,
  mobileOs,
  openItem,
  population,
  stride,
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
  session.nextSeed = seed + Math.floor(stride() / 2);
  return session;
}

export function prepareLoad(id) {
  const items = [];
  const count = population(id);
  for (let index = 0; index < count; index += 1) {
    items.push(registered(index, scenarioInteger(id, 'PREP_OPK_COUNT')));
  }
  return { items };
}

function rotated(res) {
  const body = bodyJson(res);
  return Boolean(res) && res.status === 200 && body && body.message === 'Signed prekey rotated' && body.data === null;
}

export function load(id, data) {
  const session = openItem(id, data);
  if (!session) {
    return;
  }
  resetJar();
  const res = put('/api/signal/v1/keys/signed-prekey', signedPreKey(session.nextSeed), bearer(session), true);
  finish(id, durationOf(res), rotated(res), timedOut(res));
}

export function prepareStress(id) {
  const items = [];
  const count = scenarioInteger(id, 'WAVE_COUNT');
  for (let index = 0; index < count; index += 1) {
    items.push(registered(index, scenarioInteger(id, 'PREP_OPK_COUNT')));
  }
  return { items };
}

export function stress(id, data) {
  const session = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  if (!session) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const wave = arrivalIndex();
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    bodies.push(signedPreKey(session.nextSeed + wave * width + member));
  }
  const responses = batch('PUT', '/api/signal/v1/keys/signed-prekey', bodies, () => bearer(session));
  const winners = responses.filter((res) => rotated(res)).length;
  const conflicts = responses.filter((res) => res && res.status === 409 && emptyBody(res)).length;
  const pattern = winners === 1 && conflicts === responses.length - 1 && responses.length === width;
  const results = responses.map((res) => ({
    latencyMs: durationOf(res),
    timedOut: timedOut(res),
    ok: pattern,
  }));
  finishWave(id, results);
  gap(id);
}
