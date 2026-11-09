import crypto from 'k6/crypto';
import encoding from 'k6/encoding';
import { integer, required } from '../runtime/env.js';

function b64(size) {
  return encoding.b64encode(crypto.randomBytes(size));
}

export function publicKey() {
  return b64(33);
}

export function signature() {
  return b64(64);
}

export function registrationId(seed) {
  const min = integer('REGISTRATION_ID_MIN');
  const max = integer('REGISTRATION_ID_MAX');
  const span = max - min + 1;
  if (span <= 0) {
    throw new Error('بازه registrationId نامعتبر است');
  }
  return min + (Math.abs(seed) % span);
}

export function keyId(seed) {
  const base = integer('KEY_ID_BASE');
  const max = integer('KEY_ID_MAX');
  const id = base + seed;
  if (id < 1 || id > max) {
    throw new Error('شناسه کلید از بازه مجاز خارج شد');
  }
  return id;
}

export function deviceMeta(osName) {
  return {
    os: osName,
    osVersion: required('DEVICE_OS_VERSION'),
    screenResolution: required('DEVICE_SCREEN'),
    appVersion: required('DEVICE_APP_VERSION'),
  };
}

export function oneTimePreKeys(start, count) {
  const items = [];
  for (let offset = 0; offset < count; offset += 1) {
    items.push({ id: keyId(start + offset), publicKey: publicKey() });
  }
  return items;
}

export function signedPreKey(id) {
  return { id: keyId(id), publicKey: publicKey(), signature: signature() };
}

export function registrationBody(osName, registrationSeed, signedSeed, opkStart, opkCount) {
  return Object.assign(
    {
      registrationId: registrationId(registrationSeed),
      identityPublicKey: publicKey(),
      signedPreKey: signedPreKey(signedSeed),
      oneTimePreKeys: oneTimePreKeys(opkStart, opkCount),
    },
    deviceMeta(osName),
  );
}
