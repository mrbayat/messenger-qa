import { sleep } from 'k6';
import exec from 'k6/execution';
import { integer, required, scenarioInteger, scenarioNumber } from '../runtime/env.js';
import { bearer, bodyJson, emptyBody, post, resetJar, snippet, timedOut as httpTimedOut } from '../clients/http.js';
import { invoke, okStatus, timedOut as grpcTimedOut } from '../clients/grpc.js';
import { recordCorrectness } from '../runtime/metrics.js';
import { durationOf, mobileOs } from '../runtime/iteration.js';
import { jwtClaims } from '../session/ids.js';
import { registrationBody } from '../signal/keys.js';
import { SAVE_PUSH_TOKEN } from '../messenger-notification-service/methods.js';
import { UPDATE_DISPLAY_NAME } from '../user-account-service/methods.js';
import { recordFailure, recordStep, recordSuccess } from './metrics.js';
import { emitRecord, poolDisplayName, poolPhone, poolPushToken, tokenTimes } from './pool-record.js';

// گام‌هایی که آستانهٔ تأخیر جدا دارند. نام گام کلید env آستانه است: <ID>_<STEP>_P95_MS.
export const STEPS = ['otp', 'keys', 'push', 'name'];

class StepFailure extends Error {
  constructor(step, timedOut, detail) {
    super(`${step}: ${detail}`);
    this.step = step;
    this.timedOut = timedOut;
  }
}

export function plannedCount() {
  return integer('SOCKET_POOL_COUNT');
}

function httpStep(step, res, ok, detail) {
  if (!ok) {
    throw new StepFailure(step, httpTimedOut(res), `${detail} وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`);
  }
}

function grpcStep(step, result) {
  if (!okStatus(result.res)) {
    const status = result.res ? result.res.status : 'none';
    throw new StepFailure(step, grpcTimedOut(result), `وضعیت gRPC ${status}`);
  }
  recordStep(step, result.latencyMs);
  return result.latencyMs;
}

function login(id, contact) {
  resetJar();
  const send = post('/api/auth/v1/otp/send', { contact }, null, true);
  // remainSecond یعنی OTP قبلی هنوز باز است. کد qa ثابت است، پس verify همچنان ادامه می‌دهد.
  httpStep('otp', send, Boolean(send) && send.status === 200, 'otp/send');

  const think = scenarioNumber(id, 'THINK_SECONDS');
  if (think > 0) {
    sleep(think);
  }

  resetJar();
  const verify = post('/api/auth/v1/otp/verify', { contact, otpCode: required('OTP_CODE') }, null, true);
  const body = bodyJson(verify);
  const data = body && body.data;
  httpStep('otp', verify, Boolean(verify) && verify.status === 200 && data && data.accessToken && data.refreshToken, 'otp/verify');

  let claims;
  try {
    claims = jwtClaims(data.accessToken);
  } catch (error) {
    recordCorrectness(true);
    throw new StepFailure('otp', false, String(error));
  }
  const latency = durationOf(send) + durationOf(verify);
  recordStep('otp', latency);
  return {
    latency,
    session: {
      kind: 'mobile',
      contact,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      userId: claims.userId,
      deviceId: claims.deviceId,
    },
    claims,
  };
}

function registerKeys(id, session, index) {
  // دستگاه تازه است، پس شناسهٔ کلیدها برای همهٔ کاربرها یکی است و برخوردی ندارد.
  const opkCount = scenarioInteger(id, 'OPK_COUNT');
  const body = registrationBody(mobileOs(), index, 0, 1, opkCount);
  resetJar();
  const res = post('/api/signal/v1/keys', body, bearer(session), true);
  httpStep('keys', res, Boolean(res) && res.status === 200 && emptyBody(res), 'POST /api/signal/v1/keys');
  const latency = durationOf(res);
  recordStep('keys', latency);
  return { latency, registrationId: body.registrationId, opkCount };
}

export function onboard(id) {
  const offset = exec.scenario.iterationInTest;
  if (offset >= plannedCount()) {
    return;
  }
  const index = integer('SOCKET_POOL_START') + offset;
  const contact = poolPhone(index);
  try {
    const signedIn = login(id, contact);
    const keys = registerKeys(id, signedIn.session, index);

    const pushToken = poolPushToken(index);
    const platform = required('SOCKET_POOL_PUSH_PLATFORM');
    const push = grpcStep('push', invoke(SAVE_PUSH_TOKEN, { pushToken, platform }, signedIn.session, true));

    const displayName = poolDisplayName(index);
    const name = grpcStep('name', invoke(UPDATE_DISPLAY_NAME, { displayName }, signedIn.session, true));

    recordSuccess(signedIn.latency + keys.latency + push + name);
    const session = signedIn.session;
    emitRecord(Object.assign(
      {
        index,
        phone: contact,
        userId: session.userId,
        deviceId: session.deviceId,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        displayName,
        pushToken,
        pushPlatform: platform,
        os: mobileOs(),
        registrationId: keys.registrationId,
        opkCount: keys.opkCount,
        createdAt: new Date().toISOString(),
        refreshedAt: null,
      },
      tokenTimes(signedIn.claims),
    ));
  } catch (error) {
    const step = error instanceof StepFailure ? error.step : 'internal';
    recordFailure(step, Boolean(error.timedOut));
    console.warn(`کاربر استخر ${index} (${contact}) ساخته نشد: ${error.message}`);
  }
}

