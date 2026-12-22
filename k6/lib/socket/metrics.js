import { Counter, Rate, Trend } from 'k6/metrics';

// شاخص‌های استخر کاربر.
// استخر کاربر شاخص‌های خودش را دارد، چون هر کار یک کاربر است و همهٔ کارها، نه فقط steady، شمرده می‌شوند.
export const poolOk = new Counter('pool_ok');
export const poolFailed = new Rate('pool_failed');
export const poolTimeout = new Counter('pool_timeout');
export const poolFlowLatency = new Trend('pool_flow_latency', true);
export const poolStepLatency = new Trend('pool_step_latency', true);

export function recordStep(step, latencyMs) {
  poolStepLatency.add(latencyMs, { step });
}

export function recordSuccess(flowMs) {
  poolFlowLatency.add(flowMs);
  poolFailed.add(false);
  poolOk.add(1);
}

export function recordFailure(step, timedOut) {
  poolFailed.add(true, { step });
  if (timedOut) {
    poolTimeout.add(1, { step });
  }
}

// شاخص‌های اتصال سوکت. تعریف هر کدام در PT.SOCKET.CONN.LOAD.001 بخش ۱۱ است.
export const socketConnectFailed = new Rate('socket_connect_failed');
export const socketConnectLatency = new Trend('socket_connect_latency', true);
export const socketEstablished = new Counter('socket_established');
export const socketIdentifyFailed = new Rate('socket_identify_failed');
export const socketIdentifyLatency = new Trend('socket_identify_latency', true);
export const socketIdentifySent = new Counter('socket_identify_sent');
export const socketIdentifyAcked = new Counter('socket_identify_acked');
// پیام‌هایی که سرور پس از IDENTIFY_ACK خودش می‌فرستد. تأخیر از فرستادن IDENTIFY است.
export const socketGroupListReceived = new Counter('socket_group_list_received');
export const socketGroupListFailed = new Rate('socket_group_list_failed');
export const socketGroupListLatency = new Trend('socket_group_list_latency', true);
export const socketDeviceBatchReceived = new Counter('socket_device_batch_received');
export const socketDeviceBatchRate = new Rate('socket_device_batch_rate');
export const socketDeviceBatchLatency = new Trend('socket_device_batch_latency', true);
export const socketDeviceBatchEvents = new Counter('socket_device_batch_events');
export const socketDeviceBatchErrors = new Counter('socket_device_batch_errors');
export const socketHeartbeatFailed = new Rate('socket_heartbeat_failed');
export const socketHeartbeatLatency = new Trend('socket_heartbeat_latency', true);
export const socketHeartbeatsSent = new Counter('socket_heartbeats_sent');
export const socketDropped = new Rate('socket_dropped');
export const socketClosedClean = new Counter('socket_closed_clean');
export const socketReconnects = new Counter('socket_reconnects');
export const socketServerEvents = new Counter('socket_server_events');
export const socketEnginePongs = new Counter('socket_engine_pongs');
export const socketHeldSeconds = new Trend('socket_held_seconds');
