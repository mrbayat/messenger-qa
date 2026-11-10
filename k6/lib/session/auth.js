import { sleep } from 'k6';
import { required, integer } from '../runtime/env.js';
import { jwtClaims } from './ids.js';
import {
  bearer,
  bearerToken,
  bodyJson,
  cookieValue,
  dataEmpty,
  post,
  resetJar,
  snippet,
} from '../clients/http.js';

function expect(res, status, label) {
  if (!res || res.status !== status) {
    throw new Error(`${label} وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`);
  }
}

export function loginMobile(contact) {
  resetJar();
  const send = post('/api/auth/v1/otp/send', { contact });
  expect(send, 200, `otp/send ${contact}`);
  const sent = bodyJson(send);
  if (sent && sent.data && sent.data.remainSecond !== undefined) {
    throw new Error(`otp/send ${contact} کد تازه نساخت`);
  }
  const verify = post('/api/auth/v1/otp/verify', { contact, otpCode: required('OTP_CODE') });
  expect(verify, 200, `otp/verify ${contact}`);
  const data = bodyJson(verify) && bodyJson(verify).data;
  if (!data || !data.accessToken || !data.refreshToken) {
    throw new Error(`otp/verify ${contact} توکن ندارد`);
  }
  const claims = jwtClaims(data.accessToken);
  return {
    kind: 'mobile',
    contact,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    userId: claims.userId,
    deviceId: claims.deviceId,
  };
}

export function waitForFreshOtp() {
  sleep(integer('OTP_EXPIRE_SECONDS'));
}

function readPairing(res) {
  const data = bodyJson(res) && bodyJson(res).data;
  if (!data || !data.pairingToken) {
    throw new Error(`qr/request pairingToken ندارد: ${snippet(res)}`);
  }
  return data.pairingToken;
}

export function requestPairing(anonToken) {
  const token = anonToken || issueAnonToken();
  resetJar();
  const res = post('/api/auth/v1/qr/request', null, bearerToken(token));
  expect(res, 200, 'qr/request');
  return { pairingToken: readPairing(res), anonToken: token };
}

export function issueAnonToken() {
  resetJar();
  const res = post('/api/auth/v1/qr/anon-token', null);
  expect(res, 200, 'qr/anon-token');
  const data = bodyJson(res) && bodyJson(res).data;
  if (!data || !data.tokenPair) {
    throw new Error(`qr/anon-token توکن ندارد: ${snippet(res)}`);
  }
  return data.tokenPair;
}

export function loginWeb(mobile) {
  const issued = requestPairing();
  resetJar();
  const approve = post('/api/auth/v1/qr/approve', { pairingToken: issued.pairingToken }, bearer(mobile));
  expect(approve, 200, 'qr/approve');
  if (!dataEmpty(approve)) {
    throw new Error('qr/approve data خالی نیست');
  }
  resetJar();
  const complete = post('/api/auth/v1/qr/complete', { pairingToken: issued.pairingToken }, bearerToken(issued.anonToken));
  expect(complete, 200, 'qr/complete');
  const data = bodyJson(complete) && bodyJson(complete).data;
  const accessToken = cookieValue(complete, 'accessToken');
  const refreshToken = cookieValue(complete, 'refreshToken');
  if (!data || !data.id || !data.phoneNumber || !data.deviceId || !accessToken || !refreshToken) {
    throw new Error(`qr/complete ناقص است: ${snippet(complete)}`);
  }
  if (data.phoneNumber !== mobile.contact) {
    throw new Error('phoneNumber نشست وب با شماره موبایل یکی نیست');
  }
  const claims = jwtClaims(accessToken);
  if (claims.deviceId !== data.deviceId) {
    throw new Error('deviceId کوکی وب با بدنه complete یکی نیست');
  }
  return {
    kind: 'web',
    contact: mobile.contact,
    accessToken,
    refreshToken,
    userId: claims.userId,
    deviceId: claims.deviceId,
    id: data.id,
    phoneNumber: data.phoneNumber,
  };
}

export function refreshMobile(refreshToken) {
  resetJar();
  const res = post('/api/auth/v1/token/refresh', { refreshToken });
  expect(res, 200, 'token/refresh');
  const data = bodyJson(res) && bodyJson(res).data;
  if (!data || !data.accessToken || !data.refreshToken) {
    throw new Error(`token/refresh توکن ندارد: ${snippet(res)}`);
  }
  const claims = jwtClaims(data.accessToken);
  return {
    kind: 'mobile',
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    userId: claims.userId,
    deviceId: claims.deviceId,
    contact: claims.displayName || '',
  };
}
