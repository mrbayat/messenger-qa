import { scenarioInteger } from '../runtime/env.js';
import { loginMobile, loginWeb, refreshMobile } from '../session/auth.js';
import { batch, bodyJson, cookieValue, dataEmpty, post, resetJar, timedOut, webCookies } from '../clients/http.js';
import { jwtClaims, phone } from '../session/ids.js';
import {
  closedItem,
  durationOf,
  finish,
  finishWave,
  gap,
  think,
  vus,
  waveItem,
} from '../runtime/iteration.js';

function mobiles(count) {
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const session = loginMobile(phone(index));
    items.push(session);
  }
  return items;
}

export function prepareRotate(id) {
  const total = vus(id);
  const mobileCount = scenarioInteger(id, 'MOBILE_VUS');
  if (mobileCount <= 0 || mobileCount >= total) {
    throw new Error('MOBILE_VUS باید بین یک و تعداد کاربر باشد');
  }
  const items = mobiles(mobileCount);
  for (let index = mobileCount; index < total; index += 1) {
    const approver = loginMobile(phone(index));
    items.push(loginWeb(approver, true));
  }
  return { items };
}

export function rotate(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  if (session.kind === 'mobile') {
    resetJar();
    const res = post('/api/auth/v1/token/refresh', { refreshToken: session.refreshToken }, null, true);
    const body = bodyJson(res);
    const ok = Boolean(res) && res.status === 200 && body && body.data && body.data.accessToken && body.data.refreshToken;
    if (ok) {
      session.accessToken = body.data.accessToken;
      session.refreshToken = body.data.refreshToken;
      const claims = jwtClaims(session.accessToken);
      session.userId = claims.userId;
      session.deviceId = claims.deviceId;
    }
    finish(id, durationOf(res), ok, timedOut(res));
  } else {
    resetJar();
    const res = post('/api/auth/v1/token/refresh', null, webCookies(session, ['refreshToken']), true);
    const accessToken = cookieValue(res, 'accessToken');
    const refreshToken = cookieValue(res, 'refreshToken');
    const ok = Boolean(res) && res.status === 200 && dataEmpty(res) && Boolean(accessToken) && Boolean(refreshToken);
    if (ok) {
      session.accessToken = accessToken;
      session.refreshToken = refreshToken;
    }
    finish(id, durationOf(res), ok, timedOut(res));
  }
  think(id);
}

export function prepareGrace(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    const session = loginMobile(phone(index));
    const successor = refreshMobile(session.refreshToken);
    items.push({ presented: session.refreshToken, successor: successor.refreshToken });
  }
  return { items };
}

export function grace(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  resetJar();
  const res = post('/api/auth/v1/token/refresh', { refreshToken: item.presented }, null, true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.data && body.data.accessToken && body.data.refreshToken === item.successor;
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

export function prepareSoak(id) {
  return { items: mobiles(vus(id)) };
}

export function soak(id, data) {
  rotate(id, data);
}

export function prepareStress(id) {
  return { items: mobiles(scenarioInteger(id, 'WAVE_COUNT')) };
}

export function stress(id, data) {
  const session = waveItem(data);
  const width = scenarioInteger(id, 'WAVE_WIDTH');
  if (!session) {
    finishWave(id, [{ latencyMs: 0, ok: false, timedOut: false }]);
    return;
  }
  const payloads = new Array(width).fill({ refreshToken: session.refreshToken });
  const responses = batch('POST', '/api/auth/v1/token/refresh', payloads, () => ({}));
  const tokens = responses.map((res) => {
    const body = bodyJson(res);
    return body && body.data ? body.data.refreshToken : '';
  });
  const same = tokens.every((token) => token && token === tokens[0]);
  const results = responses.map((res) => ({
    latencyMs: durationOf(res),
    timedOut: timedOut(res),
    ok: Boolean(res) && res.status === 200 && same,
  }));
  finishWave(id, results);
  gap(id);
}
