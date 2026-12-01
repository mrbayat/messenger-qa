import { invoke, okStatus, requireOk, timedOut } from '../clients/grpc.js';
import { optional } from '../runtime/env.js';
import {
  closedItem,
  finish,
  noteCorrectness,
  think,
  vus,
} from '../runtime/iteration.js';
import { loginMobile } from '../session/auth.js';
import { phone } from '../session/ids.js';
import { GET_ACTIVE_CLIENT_CONFIG } from './methods.js';

function clientPlatform() {
  const raw = optional('MAC_CLIENT_PLATFORM').trim().toLowerCase();
  return raw || 'android';
}

function platformMetadata(platform) {
  return { 'x-client-platform': platform };
}

function readNotModified(msg) {
  if (!msg) {
    return undefined;
  }
  if (typeof msg.notModified === 'boolean') {
    return msg.notModified;
  }
  if (typeof msg.not_modified === 'boolean') {
    return msg.not_modified;
  }
  return false;
}

function readVersion(msg) {
  if (!msg || msg.version === undefined || msg.version === null) {
    return 0;
  }
  return Number(msg.version);
}

function readConfigJson(msg) {
  if (!msg) {
    return null;
  }
  if (msg.configJson !== undefined && msg.configJson !== null) {
    return msg.configJson;
  }
  if (msg.config_json !== undefined && msg.config_json !== null) {
    return msg.config_json;
  }
  return null;
}

function hasNonEmptyBytes(value) {
  if (typeof value === 'string') {
    return value.length > 0;
  }
  if (Array.isArray(value) || value instanceof Uint8Array) {
    return value.length > 0;
  }
  return false;
}

function isValidFullResponse(msg, expectedPlatform) {
  if (!msg) {
    return false;
  }
  const notModified = readNotModified(msg);
  const version = readVersion(msg);
  const etag = typeof msg.etag === 'string' ? msg.etag.trim() : '';
  const platform = typeof msg.platform === 'string' ? msg.platform.trim().toLowerCase() : '';
  const configJson = readConfigJson(msg);
  return (
    notModified === false &&
    Number.isFinite(version) &&
    version > 0 &&
    etag.length > 0 &&
    platform === expectedPlatform &&
    hasNonEmptyBytes(configJson)
  );
}

function isValidNotModifiedResponse(msg, expectedVersion) {
  if (!msg) {
    return false;
  }
  const notModified = readNotModified(msg);
  const version = readVersion(msg);
  const etag = typeof msg.etag === 'string' ? msg.etag.trim() : '';
  return (
    notModified === true &&
    version === expectedVersion &&
    etag.length > 0
  );
}

export function prepare(id) {
  const items = [];
  const count = vus(id);
  for (let index = 0; index < count; index += 1) {
    items.push(loginMobile(phone(index)));
  }
  return { items, platform: clientPlatform() };
}

export function prepareNotModified(id) {
  const prepared = prepare(id);
  if (!prepared.items.length) {
    throw new Error('هیچ نشست موبایلی برای استخراج activeVersion ساخته نشد');
  }
  const probe = invoke(
    GET_ACTIVE_CLIENT_CONFIG,
    { if_none_match_version: 0 },
    prepared.items[0],
    false,
    platformMetadata(prepared.platform),
  );
  requireOk(probe, 'GetActiveClientConfig prepare');
  const msg = probe.res && probe.res.message;
  const activeVersion = readVersion(msg);
  if (!Number.isFinite(activeVersion) || activeVersion <= 0) {
    throw new Error('پاسخ GetActiveClientConfig در فاز prepare مقدار version معتبر نداشت');
  }
  return Object.assign(prepared, { activeVersion });
}

export function fetchFull(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const platform = (data && data.platform) || clientPlatform();
  const result = invoke(
    GET_ACTIVE_CLIENT_CONFIG,
    { if_none_match_version: 0 },
    session,
    true,
    platformMetadata(platform),
  );
  const statusOk = okStatus(result.res);
  const bodyOk = statusOk && isValidFullResponse(result.res && result.res.message, platform);
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, result.latencyMs, bodyOk, timedOut(result));
  think(id);
}

export function fetchNotModified(id, data) {
  const session = closedItem(data);
  if (!session) {
    finish(id, 0, false, false);
    return;
  }
  const platform = (data && data.platform) || clientPlatform();
  const activeVersion = Number(data && data.activeVersion);
  const result = invoke(
    GET_ACTIVE_CLIENT_CONFIG,
    { if_none_match_version: activeVersion },
    session,
    true,
    platformMetadata(platform),
  );
  const statusOk = okStatus(result.res);
  const bodyOk =
    statusOk && isValidNotModifiedResponse(result.res && result.res.message, activeVersion);
  if (statusOk && !bodyOk) {
    noteCorrectness(true);
  }
  finish(id, result.latencyMs, bodyOk, timedOut(result));
  think(id);
}
