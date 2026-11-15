import { invoke, okStatus, requireOk, timedOut } from '../clients/grpc.js';
import { closedItem, finish, think, vus } from '../runtime/iteration.js';
import { hiddenBio, sameName, sameProfile } from './fields.js';
import { BLOCK_USER, GET_DISPLAY_NAME, GET_USER_PROFILE_BY_ID } from './methods.js';
import { seedName, seedProfile } from './profile-seed.js';
import { pairedSessions } from './sessions.js';
import { waitUntil } from './witness.js';

function read(id, item, method, body, accept) {
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(method, body, item.session, true);
  const message = result.res ? result.res.message : null;
  finish(id, result.latencyMs, okStatus(result.res) && accept(message), timedOut(result));
  think(id);
}

export function prepareOther(id) {
  const items = pairedSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    const expected = seedProfile(items[index].targetSession, index);
    const body = { targetUserId: items[index].targetId };
    waitUntil(
      GET_USER_PROFILE_BY_ID,
      body,
      items[index].session,
      (message) => sameProfile(message, expected),
      `پروفایل دیگران ${index}`,
    );
    items[index].expected = expected;
    items[index].body = body;
  }
  return { items };
}

export function loadOther(id, data) {
  const item = closedItem(data);
  read(id, item, GET_USER_PROFILE_BY_ID, item && item.body, (message) => sameProfile(message, item.expected));
}

export function prepareBlocked(id) {
  const items = pairedSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    const expected = seedProfile(items[index].targetSession, index);
    const body = { targetUserId: items[index].targetId };
    waitUntil(
      GET_USER_PROFILE_BY_ID,
      body,
      items[index].session,
      (message) => sameProfile(message, expected),
      `پروفایل نمایان ${index}`,
    );
    requireOk(
      invoke(BLOCK_USER, { blockedId: items[index].session.userId }, items[index].targetSession, false),
      `مسدود ${index}`,
    );
    waitUntil(
      GET_USER_PROFILE_BY_ID,
      body,
      items[index].session,
      (message) => hiddenBio(message, expected.displayName),
      `بیو پنهان ${index}`,
    );
    items[index].displayName = expected.displayName;
    items[index].body = body;
  }
  return { items };
}

export function loadBlocked(id, data) {
  const item = closedItem(data);
  read(id, item, GET_USER_PROFILE_BY_ID, item && item.body, (message) => hiddenBio(message, item.displayName));
}

export function prepareName(id) {
  const items = pairedSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    const name = seedName(items[index].targetSession, index);
    const body = { targetUserId: items[index].targetId };
    waitUntil(
      GET_DISPLAY_NAME,
      body,
      items[index].session,
      (message) => sameName(message, name),
      `نام نمایشی ${index}`,
    );
    items[index].displayName = name;
    items[index].body = body;
  }
  return { items };
}

export function loadName(id, data) {
  const item = closedItem(data);
  read(id, item, GET_DISPLAY_NAME, item && item.body, (message) => sameName(message, item.displayName));
}
