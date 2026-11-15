import { sleep } from 'k6';
import { integer } from '../runtime/env.js';
import { invoke, okStatus } from '../clients/grpc.js';

export function waitUntil(method, body, session, accept, label) {
  const attempts = integer('PREP_WITNESS_ATTEMPTS');
  const pause = integer('PREP_WITNESS_INTERVAL_SECONDS');
  let streak = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const result = invoke(method, body, session, false);
    const message = result.res ? result.res.message : null;
    if (okStatus(result.res) && accept(message)) {
      streak += 1;
      if (streak >= 2) {
        return;
      }
    } else {
      streak = 0;
    }
    if (attempt + 1 < attempts) {
      sleep(pause);
    }
  }
  throw new Error(`${label} پیش از پنجره پایدار دیده نشد`);
}
