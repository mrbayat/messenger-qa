import { invoke, okStatus, timedOut } from '../clients/grpc.js';
import { closedItem, finish, think, vus } from '../runtime/iteration.js';
import { sameProfile } from './fields.js';
import { GET_USER_PROFILE } from './methods.js';
import { seedProfile } from './profile-seed.js';
import { mobileSessions } from './sessions.js';

export function prepareOwn(id) {
  const items = mobileSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    items[index].expected = seedProfile(items[index].session, index);
  }
  return { items };
}

export function loadOwn(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(GET_USER_PROFILE, {}, item.session, true);
  const message = result.res ? result.res.message : null;
  const ok = okStatus(result.res) && sameProfile(message, item.expected);
  finish(id, result.latencyMs, ok, timedOut(result));
  think(id);
}
