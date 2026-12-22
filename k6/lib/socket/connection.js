import { sleep } from 'k6';
import exec from 'k6/execution';
import ws from 'k6/ws';
import { required, scenarioInteger, scenarioNumber } from '../runtime/env.js';
import { recordCorrectness, wireCalls } from '../runtime/metrics.js';
import { handshakeFor } from './auth.js';
import {
  ENGINE_PONG,
  SOCKET_DISCONNECT,
  connectPacket,
  envelopeOf,
  eventPacket,
  parseFrame,
  socketUrl,
} from './engineio.js';
import {
  socketClosedClean,
  socketConnectFailed,
  socketConnectLatency,
  socketDeviceBatchErrors,
  socketDeviceBatchEvents,
  socketDeviceBatchLatency,
  socketDeviceBatchRate,
  socketDeviceBatchReceived,
  socketGroupListFailed,
  socketGroupListLatency,
  socketGroupListReceived,
  socketIdentifyAcked,
  socketIdentifyFailed,
  socketIdentifyLatency,
  socketIdentifySent,
  socketDropped,
  socketEnginePongs,
  socketEstablished,
  socketHeartbeatFailed,
  socketHeartbeatLatency,
  socketHeartbeatsSent,
  socketHeldSeconds,
  socketReconnects,
  socketServerEvents,
} from './metrics.js';
import { loadPool, requireUsers, userForVu } from './pool.js';

// نام رویدادها. SOURCE: socket-gateway-service | commit 7a310f1 | internal/domain/event/events.go
// و internal/interfaces/socketio/identify/identify.go
export const EVENTS = {
  heartbeat: 'HEARTBEAT',
  heartbeatAck: 'HEARTBEAT_ACK',
  identify: 'IDENTIFY',
  identifyAck: 'IDENTIFY_ACK',
  // پیام‌هایی که سرور پس از IDENTIFY_ACK خودش می‌فرستد.
  // group:list:ack همیشه، مگر خواندن گروه‌ها خطا بدهد. DEVICE_EVENT_BATCH فقط اگر برای دستگاه رویداد ذخیره‌شده باشد.
  // SOURCE: socket-gateway-service | commit 7a310f1 | internal/interfaces/socketio/identify/groups.go
  // و internal/application/service/devicesync/service.go
  groupListAck: 'group:list:ack',
  deviceEventBatch: 'DEVICE_EVENT_BATCH',
};

// رویدادهای سرور که نشانهٔ خطا یا هشدارند و جدا شمرده می‌شوند.
// SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.1
const NOTICE_EVENTS = new Set([
  'BAD_REQUEST',
  'ACCESS_DENIED',
  'NOT_FOUND',
  'INTERNAL_SERVER_ERROR',
  'auth:access-token:expired',
]);
const RATE_LIMITED = 'rate_limit_exceeded';

// پیکربندی همین سناریو یک‌بار در init خوانده می‌شود.
export function connectionPlan(id) {
  const vus = scenarioInteger(id, 'VUS');
  const connectRate = scenarioNumber(id, 'CONNECT_RATE');
  if (vus < 1 || connectRate <= 0) {
    throw new Error(`${id}: VUS و CONNECT_RATE باید مثبت باشند`);
  }
  const rampSeconds = Math.ceil(vus / connectRate);
  const steadySeconds = scenarioInteger(id, 'STEADY_SECONDS');
  const minBeat = scenarioInteger(id, 'HEARTBEAT_MIN_SECONDS');
  const maxBeat = scenarioInteger(id, 'HEARTBEAT_MAX_SECONDS');
  if (minBeat < 1 || maxBeat < minBeat) {
    throw new Error(`${id}: بازهٔ HEARTBEAT نامعتبر است`);
  }
  const ackTimeout = scenarioInteger(id, 'ACK_TIMEOUT_SECONDS');
  if (ackTimeout >= minBeat) {
    throw new Error(`${id}: ACK_TIMEOUT_SECONDS باید از کمینهٔ فاصلهٔ heartbeat کمتر باشد`);
  }
  return {
    vus,
    connectRate,
    rampSeconds,
    steadySeconds,
    minBeat,
    maxBeat,
    ackTimeout,
    connectTimeout: scenarioInteger(id, 'CONNECT_TIMEOUT_SECONDS'),
    reconnectDelay: scenarioInteger(id, 'RECONNECT_DELAY_SECONDS'),
    // توکن باید تا پایان اجرا و grace سه‌دقیقه‌ای گیت‌وی معتبر بماند. پس به طول اجرا ۶۰ ثانیه حاشیه اضافه می‌شود.
    tokenValidSeconds: rampSeconds + steadySeconds + 60,
  };
}

let users;

// فقط در init context. هر VU یک کاربر یکتای استخر می‌گیرد.
export function loadUsers(plan) {
  users = loadPool(plan.tokenValidSeconds);
  requireUsers(users, plan.vus);
  return users;
}

function heartbeatSecondsFor(plan) {
  // یک بار برای هر اتصال، یکنواخت و صحیح در بازهٔ [min, max] ثانیه.
  return plan.minBeat + Math.floor(Math.random() * (plan.maxBeat - plan.minBeat + 1));
}

function deadlineMs(plan) {
  return exec.scenario.startTime + (plan.rampSeconds + plan.steadySeconds) * 1000;
}

function send(socket, frame) {
  wireCalls.add(1);
  socket.send(frame);
}

function notice(name) {
  socketServerEvents.add(1, { event: name });
}

// payload اولین رویداد. کلاینت در پیش‌زمینه است؛ بقیهٔ فیلدها اختیاری‌اند و فرستاده نمی‌شوند.
// SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.2 و §4.3
const IDENTIFY_PAYLOAD = { appState: 'foreground' };

// یک اتصال کامل: upgrade، CONNECT، IDENTIFY به‌عنوان اولین رویداد، و HEARTBEAT با فاصلهٔ ثابت همین اتصال
// تا رسیدن پایان steady. اگر اتصال زودتر بسته شود، افتادن ثبت می‌شود و VU پس از مکث دوباره وصل می‌شود.
export function holdConnection(id, plan) {
  const deadline = deadlineMs(plan);
  const now = Date.now();
  if (now >= deadline) {
    sleep(1);
    return;
  }
  const user = userForVu(users, exec.vu.idInTest);
  const iteration = exec.vu.iterationInScenario;
  if (iteration > 0) {
    socketReconnects.add(1);
  }
  const handshake = handshakeFor(user);
  const url = socketUrl(required('SOCKET_URL'), required('SOCKET_PATH'), handshake.query);
  const beatSeconds = heartbeatSecondsFor(plan);
  const tags = { heartbeat_s: String(beatSeconds) };

  const state = {
    startedAt: Date.now(),
    connected: false,
    established: false,
    closingByUs: false,
    identifySentAt: 0,
    identifyDone: false,
    // پنجرهٔ انتظار برای پیام‌های پس از IDENTIFY_ACK. pending یعنی هنوز نرسیده و پنجره باز است.
    groupListPending: false,
    deviceBatchPending: false,
    beats: [],
    connectFailed: false,
    reason: '',
  };

  function failConnect(socket, reason) {
    if (state.established || state.connectFailed) {
      return;
    }
    state.connectFailed = true;
    state.reason = reason;
    socketConnectFailed.add(true, { reason });
    if (socket) {
      state.closingByUs = true;
      socket.close();
    }
  }

  function settleGroupList(ok, latency, reason) {
    if (!state.groupListPending) {
      return;
    }
    state.groupListPending = false;
    if (latency !== undefined) {
      socketGroupListReceived.add(1);
      socketGroupListLatency.add(latency);
    }
    socketGroupListFailed.add(!ok, { reason });
  }

  function settleDeviceBatch(received, latency, events, hasMore) {
    if (!state.deviceBatchPending) {
      return;
    }
    state.deviceBatchPending = false;
    socketDeviceBatchRate.add(received);
    if (received) {
      socketDeviceBatchReceived.add(1, { has_more: String(hasMore) });
      socketDeviceBatchLatency.add(latency);
      socketDeviceBatchEvents.add(events);
    }
  }

  // پس از IDENTIFY_ACK تا ACK_TIMEOUT_SECONDS منتظر group:list:ack و DEVICE_EVENT_BATCH می‌ماند.
  function awaitIdentifyPushes(socket) {
    state.groupListPending = true;
    state.deviceBatchPending = true;
    socket.setTimeout(() => {
      settleGroupList(false, undefined, 'timeout');
      settleDeviceBatch(false);
    }, plan.ackTimeout * 1000);
  }

  function startHeartbeats(socket) {
    socket.setInterval(() => {
      if (state.closingByUs) {
        return;
      }
      const sentAt = Date.now();
      const beat = { sentAt, done: false };
      state.beats.push(beat);
      socketHeartbeatsSent.add(1, tags);
      send(socket, eventPacket(EVENTS.heartbeat));
      socket.setTimeout(() => {
        if (!beat.done) {
          beat.done = true;
          socketHeartbeatFailed.add(true, Object.assign({ reason: 'timeout' }, tags));
        }
      }, plan.ackTimeout * 1000);
    }, beatSeconds * 1000);
  }

  function onEnvelope(socket, env) {
    if (env.event === EVENTS.identifyAck) {
      if (state.identifyDone) {
        return;
      }
      state.identifyDone = true;
      const latency = Date.now() - state.identifySentAt;
      const data = env.data || {};
      const shapeOk = env.status === 'success' && data.profile !== undefined;
      // profile.id همان کاربر نشست است و devices فقط دستگاه‌های دیگر کاربر است.
      const devices = Array.isArray(data.devices) ? data.devices : [];
      const wrongUser = shapeOk && data.profile.id !== user.userId;
      const ownListed = shapeOk && devices.includes(user.deviceId);
      const ok = shapeOk && !wrongUser && !ownListed;
      if (!ok) {
        recordCorrectness(true);
      }
      socketIdentifyLatency.add(latency);
      socketIdentifyFailed.add(!ok);
      if (ok) {
        socketIdentifyAcked.add(1);
        awaitIdentifyPushes(socket);
        state.established = true;
        socketEstablished.add(1);
        socketConnectFailed.add(false);
        startHeartbeats(socket);
      } else {
        failConnect(socket, 'identify_ack_invalid');
      }
      return;
    }
    if (env.event === EVENTS.groupListAck) {
      const data = env.data || {};
      const ok = env.status === 'success' && Array.isArray(data.groups);
      settleGroupList(ok, Date.now() - state.identifySentAt, ok ? 'ok' : 'invalid');
      return;
    }
    if (env.event === EVENTS.deviceEventBatch) {
      const data = env.data || {};
      const events = Array.isArray(data.events) ? data.events.length : 0;
      settleDeviceBatch(true, Date.now() - state.identifySentAt, events, Boolean(data.hasMore));
      return;
    }
    if (env.event === EVENTS.heartbeatAck) {
      const beat = state.beats.find((item) => !item.done);
      if (!beat) {
        return;
      }
      beat.done = true;
      const ok = env.status === 'success';
      socketHeartbeatLatency.add(Date.now() - beat.sentAt, tags);
      socketHeartbeatFailed.add(!ok, Object.assign({ reason: ok ? 'ok' : 'status' }, tags));
      return;
    }
    if (NOTICE_EVENTS.has(env.event)) {
      notice(env.event);
      if (env.event === 'INTERNAL_SERVER_ERROR' && state.deviceBatchPending) {
        // خواندن رویدادهای دستگاه پس از IDENTIFY شکست خورده است. SOURCE: devicesync/service.go emitLoadFailure
        socketDeviceBatchErrors.add(1);
      }
      if (!state.identifyDone && state.identifySentAt > 0 && env.event !== 'auth:access-token:expired') {
        // پاسخ خطا به جای IDENTIFY_ACK. مثلاً BAD_REQUEST برای payload نامعتبر.
        state.identifyDone = true;
        socketIdentifyFailed.add(true);
        failConnect(socket, env.event);
      }
    }
  }

  const res = ws.connect(url, { headers: handshake.headers, tags: { name: 'socket.io' } }, (socket) => {
    socket.on('open', () => {
      // سرور اول قاب open Engine.IO را می‌فرستد. اگر CONNECT تا CONNECT_TIMEOUT نرسد، اتصال ناموفق است.
      socket.setTimeout(() => {
        if (!state.connected) {
          failConnect(socket, 'connect_timeout');
        }
      }, plan.connectTimeout * 1000);
      // پایان نگه‌داشتن: خروج مؤدبانه از namespace و بستن.
      socket.setTimeout(() => {
        state.closingByUs = true;
        if (state.connected) {
          send(socket, SOCKET_DISCONNECT);
        }
        socket.close();
      }, Math.max(0, deadline - Date.now()));
    });

    socket.on('message', (raw) => {
      const frame = parseFrame(raw);
      switch (frame.kind) {
        case 'open':
          send(socket, connectPacket());
          break;
        case 'ping':
          socketEnginePongs.add(1);
          send(socket, ENGINE_PONG);
          break;
        case 'connect':
          state.connected = true;
          socketConnectLatency.add(Date.now() - state.startedAt);
          // اولین رویداد کاربردی اتصال. heartbeat فقط پس از IDENTIFY_ACK شروع می‌شود.
          state.identifySentAt = Date.now();
          socketIdentifySent.add(1);
          send(socket, eventPacket(EVENTS.identify, IDENTIFY_PAYLOAD));
          socket.setTimeout(() => {
            if (!state.identifyDone) {
              state.identifyDone = true;
              socketIdentifyFailed.add(true);
              failConnect(socket, 'identify_timeout');
            }
          }, plan.ackTimeout * 1000);
          break;
        case 'connect_error':
          failConnect(socket, 'connect_error');
          break;
        case 'disconnect':
          if (!state.closingByUs) {
            state.reason = state.reason || 'server_disconnect';
          }
          break;
        case 'event': {
          if (frame.name === RATE_LIMITED) {
            notice(RATE_LIMITED);
            const limited = frame.data && frame.data.event;
            if (limited === EVENTS.heartbeat) {
              const beat = state.beats.find((item) => !item.done);
              if (beat) {
                beat.done = true;
                socketHeartbeatFailed.add(true, Object.assign({ reason: 'rate_limited' }, tags));
              }
            } else if (limited === EVENTS.identify && !state.identifyDone) {
              state.identifyDone = true;
              socketIdentifyFailed.add(true);
              failConnect(socket, 'rate_limited');
            }
            break;
          }
          const env = envelopeOf(frame);
          if (env) {
            onEnvelope(socket, env);
          }
          break;
        }
        default:
          break;
      }
    });

    socket.on('error', (error) => {
      state.reason = state.reason || `ws_error:${error && error.error ? error.error() : 'unknown'}`;
    });

    socket.on('close', () => {
      const heldSeconds = (Date.now() - state.startedAt) / 1000;
      if (!state.established) {
        failConnect(null, state.reason || 'closed_before_session');
        return;
      }
      socketHeldSeconds.add(heldSeconds);
      // اتصال پیش از رسیدن پیام‌های پس از IDENTIFY بسته شد.
      settleGroupList(false, undefined, 'closed');
      settleDeviceBatch(false);
      // heartbeatهای بی‌پاسخ در لحظهٔ بسته شدن، اگر هنوز timeout نشده‌اند، ناموفق‌اند.
      for (const beat of state.beats) {
        if (!beat.done) {
          beat.done = true;
          socketHeartbeatFailed.add(true, Object.assign({ reason: 'closed' }, tags));
        }
      }
      const early = !state.closingByUs;
      socketDropped.add(early, early ? { reason: state.reason || 'closed' } : {});
      if (!early) {
        socketClosedClean.add(1);
      }
    });
  });

  if (!res || res.status !== 101) {
    // upgrade رد شد؛ مثلاً 401 از APISIX یا خطای شبکه.
    failConnect(null, `upgrade_${res ? res.status : 'none'}`);
  }
  if (state.connectFailed || (state.established && !state.closingByUs)) {
    const reason = state.reason || 'unknown';
    console.warn(`VU ${exec.vu.idInTest} کاربر ${user.index}: اتصال ${state.established ? 'افتاد' : 'برقرار نشد'} (${reason})`);
    // مکث پیش از اتصال دوباره؛ اگر کمتر از آن تا پایان مانده باشد، تا پایان صبر می‌کند تا حلقهٔ تند نسازد.
    const remaining = Math.max(0, (deadline - Date.now()) / 1000);
    sleep(Math.min(plan.reconnectDelay, remaining));
  }
}

