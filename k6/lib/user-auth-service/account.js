import { loginMobile } from '../session/auth.js';
import { bearer, bodyJson, post, resetJar, timedOut } from '../clients/http.js';
import { emailAddress, phone } from '../session/ids.js';
import { closedItem, durationOf, finish, loopStep, think, vus } from '../runtime/iteration.js';
import { vuIndex } from '../runtime/phase.js';

export function prepare(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(loginMobile(phone(index)));
  }
  return { items };
}

export function change(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const email = emailAddress(vuIndex(), loopStep(id));
  resetJar();
  const res = post('/api/auth/v1/email/change', { email }, bearer(session), true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.data && body.data.email === email.toLowerCase();
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}

export function lookup(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  resetJar();
  const res = post('/api/auth/v1/check-user', { contact: session.contact }, bearer(session), true);
  const body = bodyJson(res);
  const ok = Boolean(res) && res.status === 200 && body && body.data && body.data.exists === true;
  finish(id, durationOf(res), ok, timedOut(res));
  think(id);
}
