import { sleep } from 'k6';
import { integer, scenarioInteger } from '../runtime/env.js';
import { invoke, okStatus, requireOk, timedOut } from '../clients/grpc.js';
import { closedItem, finish, think, vus } from '../runtime/iteration.js';
import { targetId } from './ids.js';
import { BLOCK_USER, LIST_BLOCKED } from './methods.js';
import { mobileSessions } from './sessions.js';

function idsOf(res) {
  const value = res && res.message ? res.message.blockedUserIds : null;
  if (!Array.isArray(value)) {
    return [];
  }
  return value;
}

function sameIds(actual, expected) {
  if (actual.length !== expected.length) {
    return false;
  }
  const seen = {};
  for (let index = 0; index < actual.length; index += 1) {
    seen[actual[index]] = true;
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (!seen[expected[index]]) {
      return false;
    }
  }
  return true;
}

function waitForList(session, expected) {
  const attempts = integer('PREP_WITNESS_ATTEMPTS');
  const pause = integer('PREP_WITNESS_INTERVAL_SECONDS');
  let streak = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const result = invoke(LIST_BLOCKED, {}, session, false);
    if (okStatus(result.res) && sameIds(idsOf(result.res), expected)) {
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
  throw new Error('فهرست آماده پیش از پنجره پایدار دیده نشد');
}

export function prepare(id) {
  const size = scenarioInteger(id, 'LIST_SIZE');
  if (size < 1) {
    throw new Error('LIST_SIZE باید دست‌کم ۱ باشد');
  }
  const items = mobileSessions(vus(id));
  for (let index = 0; index < items.length; index += 1) {
    const blockedIds = [];
    for (let slot = 0; slot < size; slot += 1) {
      const blockedId = targetId('lst', index, slot);
      blockedIds.push(blockedId);
      requireOk(invoke(BLOCK_USER, { blockedId }, items[index].session, false), `فهرست آماده ${index}`);
    }
    items[index].blockedIds = blockedIds;
    waitForList(items[index].session, blockedIds);
  }
  return { items };
}

export function load(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const result = invoke(LIST_BLOCKED, {}, item.session, true);
  const ok = okStatus(result.res) && sameIds(idsOf(result.res), item.blockedIds);
  finish(id, result.latencyMs, ok, timedOut(result));
  think(id);
}
