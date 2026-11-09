import { scenarioInteger } from '../runtime/env.js';
import { loginMobile } from '../session/auth.js';
import { batch, bearer, bodyJson, get, resetJar, timedOut } from '../clients/http.js';
import { phone } from '../session/ids.js';
import { oneTimePreKeys } from '../signal/keys.js';
import { registerDevice, replenish, waitForCount } from '../signal/device.js';
import {
  closedItem,
  durationOf,
  finish,
  finishWave,
  gap,
  mobileOs,
  noteCorrectness,
  stride,
  think,
  vus,
  waveItem,
} from '../runtime/iteration.js';

const seen = {};

function remember(deviceId, keyId) {
  if (!seen[deviceId]) {
    seen[deviceId] = {};
  }
  if (seen[deviceId][keyId]) {
    return false;
  }
  seen[deviceId][keyId] = true;
  return true;
}

function stock(index, registerCount, extraCount) {
  const session = loginMobile(phone(index));
  const seed = index * stride();
  registerDevice(session, mobileOs(), {
    registration: seed + 1,
    signed: seed,
    opkStart: seed + 2,
    opkCount: registerCount,
  });
  if (extraCount > 0) {
    replenish(session, oneTimePreKeys(seed + 2 + registerCount, extraCount));
  }
  waitForCount(session, registerCount + extraCount);
  return session;
}

export function prepareLoad(id) {
  const registerCount = scenarioInteger(id, 'REGISTER_OPK_COUNT');
  const extraCount = scenarioInteger(id, 'REPLENISH_OPK_COUNT');
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(stock(index, registerCount, extraCount));
  }
  return { items };
}

function readBundle(session, measured) {
  resetJar();
  const path = `/api/signal/v1/keys/bundle/${encodeURIComponent(session.userId)}?deviceId=${encodeURIComponent(session.deviceId)}`;
  return get(path, bearer(session), measured);
}

function oneKey(res) {
  const body = bodyJson(res);
  const keys = body && body.data && body.data.oneTimePreKeys;
  if (!res || res.status !== 200 || !Array.isArray(keys) || keys.length !== 1 || keys[0].id === undefined) {
    return null;
  }
  return keys[0].id;
}

export function load(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const res = readBundle(session, true);
  const key = oneKey(res);
  const ok = key !== null;
  if (ok) {
    noteCorrectness(!remember(session.deviceId, key));
  }
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

export function prepareSoak(id) {
  return prepareLoad(id);
}

export function soak(id, data) {
  load(id, data);
}

export function prepareStress(id) {
  const registerCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = scenarioInteger(id, 'WAVE_COUNT');
  for (let index = 0; index < count; index += 1) {
    items.push(stock(index, registerCount, 0));
  }
  return { items };
}

export function stress(id, data) {
  const session = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  const inventory = scenarioInteger(id, 'PREP_OPK_COUNT');
  if (!session) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const path = `/api/signal/v1/keys/bundle/${encodeURIComponent(session.userId)}?deviceId=${encodeURIComponent(session.deviceId)}`;
  const responses = batch('GET', path, new Array(width).fill(null), () => bearer(session));
  let keyed = 0;
  let unique = true;
  const results = responses.map((res) => {
    const body = bodyJson(res);
    const keys = body && body.data && body.data.oneTimePreKeys;
    const shape = Boolean(res) && res.status === 200 && Array.isArray(keys) && keys.length <= 1;
    if (shape && keys.length === 1) {
      keyed += 1;
      if (!remember(session.deviceId, keys[0].id)) {
        unique = false;
      }
    }
    return { latencyMs: durationOf(res), timedOut: timedOut(res), ok: shape };
  });
  noteCorrectness(!unique || keyed > inventory);
  finishWave(id, results);
  gap(id);
}
