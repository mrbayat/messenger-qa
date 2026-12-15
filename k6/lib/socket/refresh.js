import { SharedArray } from 'k6/data';
import exec from 'k6/execution';
import { required } from '../runtime/env.js';
import { bodyJson, post, resetJar, snippet, timedOut } from '../clients/http.js';
import { recordCorrectness } from '../runtime/metrics.js';
import { durationOf } from '../runtime/iteration.js';
import { jwtClaims } from '../session/ids.js';
import { recordFailure, recordStep, recordSuccess } from './metrics.js';
import { emitRecord, tokenTimes } from './pool-record.js';

export const STEPS = ['refresh'];

// فهرست کاربرهایی که باید تازه شوند را k6/pool.py می‌سازد. قاعدهٔ انتخاب فقط همان‌جاست.
const plan = new SharedArray('socket-pool-refresh-plan', () => {
  const parsed = JSON.parse(open(required('SOCKET_POOL_REFRESH_PLAN')));
  if (!Array.isArray(parsed)) {
    throw new Error('فایل برنامهٔ تازه‌سازی آرایه نیست');
  }
  return parsed;
});

export function plannedCount() {
  return plan.length;
}

export function refreshOne() {
  const offset = exec.scenario.iterationInTest;
  if (offset >= plan.length) {
    return;
  }
  const user = plan[offset];
  resetJar();
  const res = post('/api/auth/v1/token/refresh', { refreshToken: user.refreshToken }, null, true);
  const body = bodyJson(res);
  const data = body && body.data;
  if (!res || res.status !== 200 || !data || !data.accessToken || !data.refreshToken) {
    recordFailure('refresh', timedOut(res));
    console.warn(`تازه‌سازی کاربر استخر ${user.index} رد شد: وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`);
    return;
  }
  let claims;
  try {
    claims = jwtClaims(data.accessToken);
  } catch (error) {
    recordCorrectness(true);
    recordFailure('refresh', false);
    return;
  }
  if (claims.userId !== user.userId || claims.deviceId !== user.deviceId) {
    // توکن تازه باید همان کاربر و همان دستگاه استخر باشد.
    recordCorrectness(true);
    recordFailure('refresh', false);
    console.warn(`تازه‌سازی کاربر استخر ${user.index} کاربر یا دستگاه دیگری برگرداند`);
    return;
  }
  const latency = durationOf(res);
  recordStep('refresh', latency);
  recordSuccess(latency);
  emitRecord(Object.assign(
    {
      index: user.index,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      refreshedAt: new Date().toISOString(),
    },
    tokenTimes(claims),
  ));
}
