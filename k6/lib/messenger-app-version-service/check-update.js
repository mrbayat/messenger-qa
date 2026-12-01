import { bodyJson, get, resetJar, timedOut } from '../clients/http.js';
import { optional, required } from '../runtime/env.js';
import {
  closedItem,
  durationOf,
  finish,
  noteCorrectness,
  think,
  vus,
} from '../runtime/iteration.js';
import { loginMobile } from '../session/auth.js';
import { phone } from '../session/ids.js';

const CHECK_UPDATE_PATH = '/api/app-version/v1/client/check-update';

function platformId() {
  const value = optional('MAV_PLATFORM_ID').trim();
  return value || 'Android';
}

function sendDeviceIdEnabled() {
  return optional('MAV_SEND_DEVICE_ID').trim().toLowerCase() === 'true';
}

function buildHeaders(session, versionCode) {
  const headers = {
    Authorization: `Bearer ${session.accessToken}`,
    'X-Platform-Id': platformId(),
    'X-App-Version-Code': String(versionCode),
  };
  if (sendDeviceIdEnabled() && session.deviceId) {
    headers['X-Device-ID'] = String(session.deviceId);
  }
  return { headers };
}

function isUpToDateResponse(body) {
  return (
    Boolean(body) &&
    body.updateAvailable === false &&
    body.forceUpdate === false &&
    body.latestVersion === null
  );
}

function isOutdatedResponse(body) {
  return (
    Boolean(body) &&
    body.updateAvailable === true &&
    typeof body.forceUpdate === 'boolean' &&
    body.latestVersion !== null &&
    typeof body.latestVersion === 'object' &&
    typeof body.latestVersion.versionCode === 'number' &&
    typeof body.latestVersion.versionName === 'string' &&
    body.latestVersion.versionName.length > 0
  );
}

function runCheck(id, data, versionEnvName, validateBody) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const versionCode = required(versionEnvName);
  resetJar();
  const res = get(CHECK_UPDATE_PATH, buildHeaders(session, versionCode), true);
  const body = bodyJson(res);
  const statusOk = Boolean(res) && res.status === 200;
  const bodyOk = statusOk && validateBody(body);
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, durationOf(res), bodyOk, timedOut(res));
  think(id);
}

export function prepare(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(loginMobile(phone(index)));
  }
  return { items };
}

export function checkUpToDate(id, data) {
  runCheck(id, data, 'MAV_UP_TO_DATE_VERSION_CODE', isUpToDateResponse);
}

export function checkOutdated(id, data) {
  runCheck(id, data, 'MAV_OUTDATED_VERSION_CODE', isOutdatedResponse);
}
