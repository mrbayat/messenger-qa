import { bearer, bodyJson, post, resetJar, snippet, timedOut } from '../clients/http.js';
import { optional, required, scenarioInteger } from '../runtime/env.js';
import {
  closedItem,
  durationOf,
  finish,
  loopStep,
  mobileOs,
  noteCorrectness,
  openItem,
  population,
  stride,
  think,
  vus,
} from '../runtime/iteration.js';
import { vuIndex } from '../runtime/phase.js';
import { loginMobile, waitForFreshOtp } from '../session/auth.js';
import { emailAddress, phone } from '../session/ids.js';
import { registerDevice } from '../signal/device.js';

function twoStepPin() {
  const raw = optional('UAS_TWO_STEP_PIN').trim();
  return raw || '482913';
}

function enableTwoStepUnmeasured(session, recoveryEmail, pinCode) {
  resetJar();
  const res = post(
    '/api/auth/v1/two-step/enable',
    { recoveryEmail, pinCode },
    bearer(session),
    false,
  );
  const body = bodyJson(res);
  if (!res || res.status !== 200 || !body || !body.data || body.data.twoStepEnabled !== true) {
    throw new Error(
      `آماده‌سازی two-step/enable ناموفق بود: وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`,
    );
  }
}

function fetchChallengeToken(contact) {
  resetJar();
  const send = post('/api/auth/v1/otp/send', { contact }, null, false);
  if (!send || send.status !== 200) {
    return { token: '', timedOut: timedOut(send) };
  }
  resetJar();
  const verify = post(
    '/api/auth/v1/otp/verify',
    { contact, otpCode: required('OTP_CODE') },
    null,
    false,
  );
  const body = bodyJson(verify);
  const data = body && body.data;
  if (
    !verify ||
    verify.status !== 200 ||
    !data ||
    data.status !== 'two_step_required' ||
    typeof data.challengeToken !== 'string' ||
    data.challengeToken.length === 0
  ) {
    return { token: '', timedOut: timedOut(verify) };
  }
  return { token: data.challengeToken, timedOut: false };
}

export function prepareEnable(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(loginMobile(phone(index)));
  }
  return { items, pinCode: twoStepPin() };
}

export function enable(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const recoveryEmail = emailAddress(vuIndex(), loopStep(id));
  const pinCode = (data && data.pinCode) || twoStepPin();
  resetJar();
  const res = post(
    '/api/auth/v1/two-step/enable',
    { recoveryEmail, pinCode },
    bearer(session),
    true,
  );
  const body = bodyJson(res);
  const statusOk = Boolean(res) && res.status === 200;
  const bodyOk =
    statusOk &&
    Boolean(body && body.data) &&
    body.data.twoStepEnabled === true &&
    body.data.recoveryEmail === recoveryEmail.toLowerCase();
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, durationOf(res), bodyOk, timedOut(res));
  think(id);
}

export function prepareDisable(id) {
  const count = population(id);
  const pinCode = twoStepPin();
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const session = loginMobile(phone(index));
    enableTwoStepUnmeasured(session, emailAddress(index, 0), pinCode);
    items.push(session);
  }
  return { items, pinCode };
}

export function disable(id, data) {
  const session = openItem(id, data);
  if (!session) {
    return;
  }
  const pinCode = (data && data.pinCode) || twoStepPin();
  resetJar();
  const res = post('/api/auth/v1/two-step/disable', { pinCode }, bearer(session), true);
  const body = bodyJson(res);
  const statusOk = Boolean(res) && res.status === 200;
  const bodyOk =
    statusOk &&
    Boolean(body && body.data) &&
    body.data.twoStepEnabled === false;
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, durationOf(res), bodyOk, timedOut(res));
}

export function prepareVerify(id) {
  const count = population(id);
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const gap = stride();
  const pinCode = twoStepPin();
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const contact = phone(index);
    const session = loginMobile(contact);
    const seed = index * gap;
    registerDevice(session, mobileOs(), {
      registration: seed + 1,
      signed: seed,
      opkStart: seed + 1,
      opkCount,
    });
    enableTwoStepUnmeasured(session, emailAddress(index, 0), pinCode);
    items.push(contact);
  }
  waitForFreshOtp();
  return { items, pinCode };
}

export function verify(id, data) {
  const contact = openItem(id, data);
  if (!contact) {
    return;
  }
  const challenge = fetchChallengeToken(contact);
  if (!challenge.token) {
    finish(id, 0, false, challenge.timedOut);
    return;
  }
  const pinCode = (data && data.pinCode) || twoStepPin();
  resetJar();
  const res = post(
    '/api/auth/v1/two-step/verify',
    { challengeToken: challenge.token, pinCode },
    null,
    true,
  );
  const body = bodyJson(res);
  const statusOk = Boolean(res) && res.status === 200;
  const bodyOk =
    statusOk &&
    Boolean(body && body.data) &&
    typeof body.data.accessToken === 'string' &&
    body.data.accessToken.length > 0 &&
    typeof body.data.refreshToken === 'string' &&
    body.data.refreshToken.length > 0;
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, durationOf(res), bodyOk, timedOut(res));
}
