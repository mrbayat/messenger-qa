import { scenarioInteger } from '../runtime/env.js';
import { loginMobile, loginWeb, requestPairing } from '../session/auth.js';
import {
  bearer,
  bearerToken,
  bodyJson,
  cookieValue,
  dataEmpty,
  get,
  post,
  resetJar,
  timedOut,
} from '../clients/http.js';
import { phone } from '../session/ids.js';
import { registerDevice } from '../signal/device.js';
import {
  closedItem,
  durationOf,
  finish,
  mobileOs,
  openItem,
  population,
  stride,
  think,
  vus,
} from '../runtime/iteration.js';

export function prepareWebLogin(id) {
  const items = [];
  const count = population(id);
  for (let index = 0; index < count; index += 1) {
    items.push(loginMobile(phone(index)));
  }
  return { items };
}

export function webLogin(id, data) {
  const mobile = openItem(id, data);
  if (!mobile) {
    return;
  }
  const steps = [];
  resetJar();
  const anon = post('/api/auth/v1/qr/anon-token', null, null, true);
  steps.push(anon);
  const anonToken = bodyJson(anon) && bodyJson(anon).data && bodyJson(anon).data.tokenPair;
  let ok = Boolean(anon) && anon.status === 200 && Boolean(anonToken);
  if (!ok) {
    finish(id, durationOf(anon), false, timedOut(anon));
    return;
  }
  think(id);
  resetJar();
  const request = post('/api/auth/v1/qr/request', null, bearerToken(anonToken), true);
  steps.push(request);
  const pairingToken = bodyJson(request) && bodyJson(request).data && bodyJson(request).data.pairingToken;
  ok = request.status === 200 && Boolean(pairingToken);
  if (!ok) {
    finish(id, durationOf(anon) + durationOf(request), false, timedOut(anon) || timedOut(request));
    return;
  }
  think(id);
  resetJar();
  const approve = post('/api/auth/v1/qr/approve', { pairingToken }, bearer(mobile), true);
  steps.push(approve);
  ok = approve.status === 200 && dataEmpty(approve);
  if (!ok) {
    finish(id, steps.reduce((sum, res) => sum + durationOf(res), 0), false, steps.some((res) => timedOut(res)));
    return;
  }
  think(id);
  resetJar();
  const complete = post('/api/auth/v1/qr/complete', { pairingToken }, bearerToken(anonToken), true);
  steps.push(complete);
  const body = bodyJson(complete);
  const accessToken = cookieValue(complete, 'accessToken');
  const refreshToken = cookieValue(complete, 'refreshToken');
  ok = complete.status === 200 && body && body.data && body.data.id && body.data.phoneNumber && body.data.deviceId && accessToken && refreshToken && body.data.phoneNumber === mobile.contact;
  finish(id, steps.reduce((sum, res) => sum + durationOf(res), 0), ok, steps.some((res) => timedOut(res)));
}

export function preparePoll(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(requestPairing());
  }
  return { items };
}

export function poll(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  resetJar();
  const res = get(`/api/auth/v1/qr/status?pairingToken=${encodeURIComponent(item.pairingToken)}`, bearerToken(item.anonToken), true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.data && body.data.status === 'pending';
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

function register(session, osName, index, slot, opkCount) {
  const gap = stride();
  const seed = index * gap + slot * (opkCount + 2);
  registerDevice(session, osName, {
    registration: seed + 1,
    signed: seed,
    opkStart: seed + 1,
    opkCount,
  });
}

export function prepareCap(id) {
  const count = population(id);
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const mobile = loginMobile(phone(index));
    register(mobile, mobileOs(), index, 0, opkCount);
    for (let webSlot = 1; webSlot <= 2; webSlot += 1) {
      const web = loginWeb(mobile);
      register(web, 'Web', index, webSlot, opkCount);
    }
    const issued = requestPairing();
    resetJar();
    const approve = post('/api/auth/v1/qr/approve', { pairingToken: issued.pairingToken }, bearer(mobile));
    if (!approve || approve.status !== 400) {
      throw new Error(`probe approve برای ${mobile.contact} باید ۴۰۰ باشد و ${approve ? approve.status : 'none'} بود`);
    }
    resetJar();
    const status = get(`/api/auth/v1/qr/status?pairingToken=${encodeURIComponent(issued.pairingToken)}`, bearerToken(issued.anonToken));
    const body = bodyJson(status);
    if (!status || status.status !== 200 || !body || !body.data || body.data.status !== 'pending') {
      throw new Error(`probe status برای ${mobile.contact} pending نماند`);
    }
    items.push(mobile);
  }
  return { items };
}

export function cap(id, data) {
  const mobile = openItem(id, data);
  if (!mobile) {
    return;
  }
  resetJar();
  const anon = post('/api/auth/v1/qr/anon-token', null, null, true);
  const anonToken = bodyJson(anon) && bodyJson(anon).data && bodyJson(anon).data.tokenPair;
  if (!anon || anon.status !== 200 || !anonToken) {
    finish(id, durationOf(anon), false, timedOut(anon));
    return;
  }
  resetJar();
  const request = post('/api/auth/v1/qr/request', null, bearerToken(anonToken), true);
  const pairingToken = bodyJson(request) && bodyJson(request).data && bodyJson(request).data.pairingToken;
  const requestOk = Boolean(request) && request.status === 200 && Boolean(pairingToken);
  if (!requestOk) {
    finish(id, durationOf(anon) + durationOf(request), false, timedOut(anon) || timedOut(request));
    return;
  }
  think(id);
  resetJar();
  const approve = post('/api/auth/v1/qr/approve', { pairingToken }, bearer(mobile), true);
  const latency = durationOf(anon) + durationOf(request) + durationOf(approve);
  resetJar();
  const status = get(`/api/auth/v1/qr/status?pairingToken=${encodeURIComponent(pairingToken || '')}`, bearerToken(anonToken), true);
  const body = bodyJson(status);
  const ok = requestOk && approve && approve.status === 400 && status && status.status === 200 && body && body.data && body.data.status === 'pending';
  finish(id, latency, ok, timedOut(request) || timedOut(approve) || timedOut(status));
}
