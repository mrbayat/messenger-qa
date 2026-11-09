import { scenarioInteger } from '../runtime/env.js';
import { loginMobile, loginWeb } from '../session/auth.js';
import { phone } from '../session/ids.js';
import { registerDevice } from '../signal/device.js';
import {
  cacheUserDevices,
  countUserDevices,
  deleteUser,
  grpcTimedOut,
  logoutWebDevice,
  message,
  ok,
  sameMembers,
  waitForDeviceCount,
} from '../clients/grpc.js';
import {
  closedItem,
  finish,
  mobileOs,
  openItem,
  population,
  stride,
  think,
  vus,
} from '../runtime/iteration.js';

function pair(index, opkCount) {
  const mobile = loginMobile(phone(index));
  const mobileSeed = index * stride();
  registerDevice(mobile, mobileOs(), {
    registration: mobileSeed + 1,
    signed: mobileSeed,
    opkStart: mobileSeed + 2,
    opkCount,
  });
  const web = loginWeb(mobile, true);
  const webSeed = mobileSeed + Math.floor(stride() / 2);
  registerDevice(web, 'Web', {
    registration: webSeed + 1,
    signed: webSeed,
    opkStart: webSeed + 2,
    opkCount,
  });
  return {
    userId: mobile.userId,
    deviceIds: [mobile.deviceId, web.deviceId],
    web,
  };
}

export function prepareCount(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    const item = pair(index, opkCount);
    waitForDeviceCount(item.userId, item.deviceIds.length);
    items.push(item);
  }
  return { items };
}

export function count(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const started = Date.now();
  const res = countUserDevices(item.userId, true);
  const matched = ok(res) && Number(message(res).count) === item.deviceIds.length;
  finish(id, Date.now() - started, matched, grpcTimedOut(res));
  think(id);
}

export function prepareCache(id) {
  return prepareCount(id);
}

export function cache(id, data) {
  const item = closedItem(data);
  if (!item) {
    finish(id, 0, false, false);
    return;
  }
  const started = Date.now();
  const res = cacheUserDevices(item.userId, true);
  const matched = ok(res) && message(res).cached === true;
  finish(id, Date.now() - started, matched, grpcTimedOut(res));
  think(id);
}

export function prepareLogout(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = population(id);
  for (let index = 0; index < count; index += 1) {
    const mobile = loginMobile(phone(index));
    const web = loginWeb(mobile, true);
    const seed = index * stride();
    registerDevice(web, 'Web', {
      registration: seed + 1,
      signed: seed,
      opkStart: seed + 2,
      opkCount,
    });
    items.push({ userId: web.userId, deviceId: web.deviceId });
  }
  return { items };
}

export function logout(id, data) {
  const item = openItem(id, data);
  if (!item) {
    return;
  }
  const started = Date.now();
  const res = logoutWebDevice(item.userId, item.deviceId, true);
  finish(id, Date.now() - started, ok(res), grpcTimedOut(res));
}

export function prepareDelete(id) {
  const opkCount = scenarioInteger(id, 'PREP_OPK_COUNT');
  const items = [];
  const count = population(id);
  for (let index = 0; index < count; index += 1) {
    items.push(pair(index, opkCount));
  }
  return { items };
}

export function remove(id, data) {
  const item = openItem(id, data);
  if (!item) {
    return;
  }
  const started = Date.now();
  const res = deleteUser(item.userId, true);
  const ids = message(res).deviceIds || message(res).device_ids || [];
  const matched = ok(res) && sameMembers(ids, item.deviceIds);
  finish(id, Date.now() - started, matched, grpcTimedOut(res));
}
