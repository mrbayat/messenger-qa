import { scenarioInteger } from '../runtime/env.js';
import { loginMobile, loginWeb } from '../session/auth.js';
import {
  bearer,
  cookieCleared,
  dataEmpty,
  post,
  resetJar,
  timedOut,
  webCookies,
} from '../clients/http.js';
import { phone } from '../session/ids.js';
import { registerDevice } from '../signal/device.js';
import {
  durationOf,
  finish,
  mobileOs,
  noteCorrectness,
  openItem,
  population,
  stride,
} from '../runtime/iteration.js';

function registeredWeb(index, opkCount) {
  const mobile = loginMobile(phone(index));
  const web = loginWeb(mobile);
  const gap = stride();
  const seed = index * gap;
  registerDevice(web, 'Web', {
    registration: seed + 1,
    signed: seed,
    opkStart: seed + 1,
    opkCount,
  });
  return { mobile, web };
}

export function prepareDevice(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = population(id);
  for (let index = 0; index < count; index += 1) {
    const pair = registeredWeb(index, opkCount);
    items.push({ bearer: pair.mobile, deviceId: pair.web.deviceId });
  }
  return { items };
}

export function device(id, data) {
  const item = openItem(id, data);
  if (!item) {
    return;
  }
  resetJar();
  const res = post('/api/auth/v1/devices/logout', { deviceId: item.deviceId }, bearer(item.bearer), true);
  const ok = Boolean(res) && res.status === 200 && dataEmpty(res);
  finish(id, durationOf(res), ok, timedOut(res));
}

export function prepareWeb(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = population(id);
  for (let index = 0; index < count; index += 1) {
    items.push(registeredWeb(index, opkCount).web);
  }
  return { items };
}

export function web(id, data) {
  const session = openItem(id, data);
  if (!session) {
    return;
  }
  resetJar();
  const res = post('/api/auth/v1/web/logout', null, webCookies(session), true);
  const cleared = cookieCleared(res, 'accessToken') && cookieCleared(res, 'refreshToken');
  const ok = Boolean(res) && res.status === 200 && dataEmpty(res) && cleared;
  finish(id, durationOf(res), ok, timedOut(res));
}

export function prepareMobile(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const gap = stride();
  const count = population(id);
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const mobile = loginMobile(phone(index));
    const seed = index * gap;
    registerDevice(mobile, mobileOs(), {
      registration: seed + 1,
      signed: seed,
      opkStart: seed + 1,
      opkCount,
    });
    items.push(mobile);
  }
  return { items };
}

export function mobile(id, data) {
  const session = openItem(id, data);
  if (!session) {
    return;
  }
  resetJar();
  const res = post('/api/auth/v1/logout', null, bearer(session), true);
  const statusOk = Boolean(res) && res.status === 200;
  const bodyOk = statusOk && dataEmpty(res);
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, durationOf(res), bodyOk, timedOut(res));
}
