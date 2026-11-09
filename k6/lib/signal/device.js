import { sleep } from 'k6';
import { integer } from '../runtime/env.js';
import { bearer, bodyJson, emptyBody, get, post, resetJar, snippet, webCookies } from '../clients/http.js';
import { registrationBody } from './keys.js';

function authOf(session) {
  resetJar();
  if (session.kind === 'web') {
    return webCookies(session);
  }
  return bearer(session);
}

export function registerDevice(session, osName, seeds) {
  const body = registrationBody(osName, seeds.registration, seeds.signed, seeds.opkStart, seeds.opkCount);
  const res = post('/api/signal/v1/keys', body, authOf(session));
  if (!res || res.status !== 200 || !emptyBody(res)) {
    throw new Error(`POST /keys وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`);
  }
  return body;
}

export function replenish(session, keys) {
  const res = post('/api/signal/v1/keys/prekeys', { oneTimePreKeys: keys }, authOf(session));
  if (!res || res.status !== 200 || !emptyBody(res)) {
    throw new Error(`POST /keys/prekeys وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`);
  }
}

export function ownKeyCount(session) {
  const res = get('/api/signal/v1/keys/count', authOf(session));
  const body = bodyJson(res);
  if (!res || res.status !== 200 || !body || typeof body.count !== 'number') {
    throw new Error(`GET /keys/count وضعیت ${res ? res.status : 'none'} بدنه ${snippet(res)}`);
  }
  return body.count;
}

export function waitForCount(session, expected) {
  const attempts = integer('PREP_WITNESS_ATTEMPTS');
  const pause = integer('PREP_WITNESS_INTERVAL_SECONDS');
  let last = -1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    last = ownKeyCount(session);
    if (last === expected) {
      return;
    }
    sleep(pause);
  }
  throw new Error(`موجودی کلید ${last} شد و به ${expected} نرسید`);
}
