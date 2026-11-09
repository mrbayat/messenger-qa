import { scenarioInteger } from '../runtime/env.js';
import { loginMobile, loginWeb } from '../session/auth.js';
import { batch, bearer, emptyBody, post, resetJar, timedOut, webCookies } from '../clients/http.js';
import { phone } from '../session/ids.js';
import { registrationBody } from '../signal/keys.js';
import { arrivalIndex } from '../runtime/phase.js';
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

function authParams(session) {
  if (session.kind === 'web') {
    return webCookies(session);
  }
  return bearer(session);
}

function sessionAt(index, kind) {
  const mobile = loginMobile(phone(index));
  if (kind === 'mobile') {
    return mobile;
  }
  return loginWeb(mobile, true);
}

export function prepareLoad(id) {
  const count = population(id);
  if (count % 2 !== 0) {
    throw new Error('جمعیت ثبت باید زوج باشد');
  }
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const kind = index % 2 === 0 ? 'mobile' : 'web';
    items.push({ session: sessionAt(index, kind), osName: kind === 'mobile' ? mobileOs() : 'Web' });
  }
  return { items };
}

export function load(id, data) {
  const item = openItem(id, data);
  if (!item) {
    return;
  }
  const opkCount = scenarioInteger(id, 'OPK_COUNT');
  const seed = arrivalIndex() * stride();
  const body = registrationBody(item.osName, seed + 1, seed, seed + 2, opkCount);
  resetJar();
  const res = post('/api/signal/v1/keys', body, authParams(item.session), true);
  const ok = Boolean(res) && res.status === 200 && emptyBody(res);
  finish(id, durationOf(res), ok, timedOut(res));
}

export function prepareStress(id) {
  const count = scenarioInteger(id, 'WAVE_COUNT');
  const items = [];
  for (let index = 0; index < count; index += 1) {
    items.push(loginMobile(phone(index)));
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
  const wave = arrivalIndex();
  const bodies = [];
  for (let member = 0; member < width; member += 1) {
    const seed = (wave * width + member) * stride();
    bodies.push(registrationBody(mobileOs(), seed + 1, seed, seed + 2, opkCount));
  }
  const responses = batch('POST', '/api/signal/v1/keys', bodies, () => authParams(session));
  const winners = responses.filter((res) => res && res.status === 200 && emptyBody(res)).length;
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
