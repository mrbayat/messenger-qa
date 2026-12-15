import grpc from 'k6/net/grpc';
import { required } from '../runtime/env.js';
import { wireCalls } from '../runtime/metrics.js';

// مسیر proto از جای همین فایل حساب می‌شود، نه از جای اسکریپت سناریو،
// تا اسکریپت با هر عمقی (services/، socket/، e2e/) همین کلاینت را صدا بزند.
const PROTO_ROOT = decodeURIComponent(import.meta.resolve('../../proto').replace(/^file:\/\//, ''));

const client = new grpc.Client();
client.load(
  [PROTO_ROOT],
  'blocked/v1/blocked.proto',
  'notification/v1/user_device.proto',
  'user_account/external/user_account_external.proto',
  'clientconfig/v1/client_config.proto',
);

let connected = false;

function connect() {
  if (connected) {
    return;
  }
  client.connect(required('GATEWAY_GRPC_ADDR'), {
    plaintext: required('GATEWAY_GRPC_PLAINTEXT') === 'true',
    timeout: required('GRPC_CONNECT_TIMEOUT'),
  });
  connected = true;
}

function callParams(session, extraMetadata) {
  return {
    metadata: Object.assign(
      { authorization: `Bearer ${session.accessToken}` },
      extraMetadata || {},
    ),
    timeout: required('GRPC_TIMEOUT'),
  };
}

function settled(res, started) {
  return { res, latencyMs: Date.now() - started };
}

export function invoke(method, body, session, measured, extraMetadata) {
  connect();
  if (measured) {
    wireCalls.add(1);
  }
  const started = Date.now();
  try {
    return settled(client.invoke(method, body, callParams(session, extraMetadata)), started);
  } catch (error) {
    return { res: null, latencyMs: Date.now() - started, error };
  }
}

export async function invokeAll(method, bodies, session, extraMetadata) {
  connect();
  wireCalls.add(bodies.length);
  const params = callParams(session, extraMetadata);
  const calls = bodies.map((body) => {
    const started = Date.now();
    return client.asyncInvoke(method, body, params).then(
      (res) => settled(res, started),
      (error) => ({ res: null, latencyMs: Date.now() - started, error }),
    );
  });
  return Promise.all(calls);
}

export function okStatus(res) {
  return Boolean(res) && res.status === grpc.StatusOK;
}

export function timedOut(result) {
  if (!result || !result.res) {
    return true;
  }
  if (result.res.status === grpc.StatusDeadlineExceeded) {
    return true;
  }
  const message = result.res.error ? String(result.res.error) : '';
  const lower = message.toLowerCase();
  return lower.indexOf('timeout') !== -1 || lower.indexOf('deadline') !== -1;
}

export function requireOk(result, label) {
  if (!okStatus(result && result.res)) {
    const status = result && result.res ? result.res.status : 'none';
    throw new Error(`${label} وضعیت ${status}`);
  }
}
