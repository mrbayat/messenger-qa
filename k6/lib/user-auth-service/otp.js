import { required, scenarioInteger } from '../runtime/env.js';
import { loginMobile, waitForFreshOtp } from '../session/auth.js';
import { bearer, bodyJson, post, resetJar, timedOut } from '../clients/http.js';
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

function freshPhones(count) {
  const items = [];
  for (let index = 0; index < count; index += 1) {
    items.push(phone(index));
  }
  return items;
}

export function prepareFirst(id) {
  return { items: freshPhones(population(id)) };
}

function loginPair(contact, measured) {
  resetJar();
  const send = post('/api/auth/v1/otp/send', { contact }, null, measured);
  const sendOk = Boolean(send) && send.status === 200;
  const sent = bodyJson(send);
  const fresh = sendOk && (!sent || !sent.data || sent.data.remainSecond === undefined);
  return { send, sendOk: fresh, sendMs: durationOf(send) };
}

export function first(id, data) {
  const contact = openItem(id, data);
  if (!contact) {
    return;
  }
  const sent = loginPair(contact, true);
  if (!sent.sendOk) {
    finish(id, sent.sendMs, false, timedOut(sent.send));
    return;
  }
  think(id);
  resetJar();
  const verify = post('/api/auth/v1/otp/verify', { contact, otpCode: required('OTP_CODE') }, null, true);
  const body = bodyJson(verify);
  const ok = Boolean(verify) && verify.status === 200 && body && body.data && body.data.accessToken && body.data.refreshToken;
  finish(id, sent.sendMs + durationOf(verify), ok, timedOut(sent.send) || timedOut(verify));
}

export function prepareRepeat(id) {
  const contact = phone(0);
  const sent = loginPair(contact, false);
  if (!sent.sendOk) {
    throw new Error(`آماده‌سازی otp/send برای ${contact} کد تازه نساخت`);
  }
  return { items: new Array(vus(id)).fill(contact) };
}

export function repeat(id, data) {
  const contact = closedItem(data);
  if (!contact) {
    finish(id, 0, false, false);
    return;
  }
  resetJar();
  const res = post('/api/auth/v1/otp/send', { contact }, null, true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.data && typeof body.data.remainSecond === 'number';
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

export function prepareExisting(id) {
  const count = population(id);
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const gap = stride();
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const contact = phone(index);
    const session = loginMobile(contact);
    registerDevice(session, mobileOs(), {
      registration: index + 1,
      signed: index * gap,
      opkStart: index * gap + 1,
      opkCount,
    });
    resetJar();
    const looked = post('/api/auth/v1/check-user', { contact }, bearer(session));
    const body = bodyJson(looked);
    if (!looked || looked.status !== 200 || !body || !body.data || body.data.exists !== true) {
      throw new Error(`check-user برای ${contact} وجود کاربر را نشان نداد`);
    }
    items.push(contact);
  }
  waitForFreshOtp();
  return { items };
}

export function existing(id, data) {
  first(id, data);
}
