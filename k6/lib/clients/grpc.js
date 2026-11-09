import { sleep } from 'k6';
import grpc from 'k6/net/grpc';
import { flag, required } from '../runtime/env.js';
import { wireCalls } from '../runtime/metrics.js';

const client = new grpc.Client();
client.load(['../../../../k6/proto'], 'user_device.proto');

let connected = false;

function api() {
  if (!connected) {
    client.connect(required('GRPC_TARGET'), {
      plaintext: flag('GRPC_PLAINTEXT'),
      timeout: required('GRPC_TIMEOUT'),
    });
    connected = true;
  }
  return client;
}

function call(method, payload, measured) {
  if (measured) {
    wireCalls.add(1);
  }
  return api().invoke(`signalkeys.userdevice.v1.UserDeviceService/${method}`, payload, {
    metadata: { 'x-api-key': required('GRPC_API_KEY') },
    timeout: required('GRPC_TIMEOUT'),
  });
}

export function countUserDevices(userId, measured) {
  return call('CountUserDevices', { userId }, measured);
}

export function cacheUserDevices(userId, measured) {
  return call('CacheUserDevices', { userId }, measured);
}

export function logoutWebDevice(userId, deviceId, measured) {
  return call('LogoutWebDevice', { userId, deviceId }, measured);
}

export function deleteUser(userId, measured) {
  return call('DeleteUser', { userId }, measured);
}

export function ok(response) {
  return Boolean(response) && response.status === grpc.StatusOK;
}

export function message(response) {
  return response && response.message ? response.message : {};
}

export function grpcTimedOut(response) {
  if (!response) {
    return true;
  }
  const error = response.error ? String(response.error) : '';
  return error.toLowerCase().indexOf('timeout') !== -1 || response.status === grpc.StatusDeadlineExceeded;
}

export function sameMembers(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
    return false;
  }
  const seen = {};
  for (const item of left) {
    seen[item] = (seen[item] || 0) + 1;
  }
  for (const item of right) {
    if (!seen[item]) {
      return false;
    }
    seen[item] -= 1;
  }
  return true;
}

export function waitForDeviceCount(userId, expected) {
  const attempts = Number(required('PREP_WITNESS_ATTEMPTS'));
  const pause = Number(required('PREP_WITNESS_INTERVAL_SECONDS'));
  let last = -1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = countUserDevices(userId, false);
    if (ok(response)) {
      last = Number(message(response).count);
      if (last === expected) {
        return;
      }
    }
    sleep(pause);
  }
  throw new Error(`CountUserDevices ${last} شد و به ${expected} نرسید`);
}
