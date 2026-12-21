// پروتکل Socket.IO نسخهٔ ۴ روی Engine.IO نسخهٔ ۴، فقط transport برابر websocket.
// k6 کلاینت Socket.IO ندارد؛ این فایل همان چند قاب لازم را می‌سازد و می‌خواند.
//
// قاب‌های Engine.IO (هر قاب WebSocket یک بسته):
//   0{...}  open از سرور: sid، pingInterval، pingTimeout
//   2       ping از سرور  →  کلاینت باید 3 (pong) بفرستد
//   1       close
//   4...    message؛ بدنهٔ آن بستهٔ Socket.IO است
// بسته‌های Socket.IO داخل 4:
//   40{...} CONNECT به namespace پیش‌فرض؛ پاسخ سرور 40{"sid":...}
//   41      DISCONNECT
//   42[...] EVENT: ["name", payload?]
//   43..    ACK
//   44{...} CONNECT_ERROR
// SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.1

export const ENGINE_PONG = '3';
export const SOCKET_CONNECT = '40';
export const SOCKET_DISCONNECT = '41';

// base مثل wss://host و path مثل /socket.io/ (پیش‌فرض سرور).
// SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.1
export function socketUrl(base, enginePath, extraQuery) {
  const host = String(base).replace(/\?.*$/, '').replace(/\/+$/, '');
  const trimmedPath = `/${String(enginePath).replace(/^\/+|\/+$/g, '')}/`;
  const path = `${host}${trimmedPath}`;
  const query = ['EIO=4', 'transport=websocket'];
  for (const [key, value] of Object.entries(extraQuery || {})) {
    query.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  return `${path}?${query.join('&')}`;
}

export function connectPacket(auth) {
  return auth ? `${SOCKET_CONNECT}${JSON.stringify(auth)}` : SOCKET_CONNECT;
}

export function eventPacket(name, payload) {
  const args = payload === undefined ? [name] : [name, payload];
  return `42${JSON.stringify(args)}`;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    return undefined;
  }
}

// یک قاب ورودی را به شیء ساده تبدیل می‌کند:
//   { kind: 'open', data } | { kind: 'ping' } | { kind: 'close' }
//   { kind: 'connect', data } | { kind: 'connect_error', data } | { kind: 'disconnect' }
//   { kind: 'event', name, data } | { kind: 'other', raw }
export function parseFrame(raw) {
  const text = typeof raw === 'string' ? raw : String(raw);
  const engineType = text.charAt(0);
  if (engineType === '0') {
    return { kind: 'open', data: parseJson(text.slice(1)) };
  }
  if (engineType === '2') {
    return { kind: 'ping' };
  }
  if (engineType === '1') {
    return { kind: 'close' };
  }
  if (engineType !== '4') {
    return { kind: 'other', raw: text };
  }
  const socketType = text.charAt(1);
  // بعد از نوع بسته ممکن است namespace (شروع با /) و شناسهٔ ack (رقم) بیاید.
  let body = text.slice(2);
  if (body.startsWith('/')) {
    const comma = body.indexOf(',');
    body = comma === -1 ? '' : body.slice(comma + 1);
  }
  if (socketType === '0') {
    return { kind: 'connect', data: parseJson(body) };
  }
  if (socketType === '1') {
    return { kind: 'disconnect' };
  }
  if (socketType === '4') {
    return { kind: 'connect_error', data: parseJson(body) };
  }
  if (socketType === '2') {
    const json = body.replace(/^\d+/, '');
    const args = parseJson(json);
    if (!Array.isArray(args) || typeof args[0] !== 'string') {
      return { kind: 'other', raw: text };
    }
    return { kind: 'event', name: args[0], data: args[1] };
  }
  return { kind: 'other', raw: text };
}

// پاسخ‌های سرور روی کانال ثابت "message" با پوشش {event, status, data} می‌آیند.
// SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.1
export const MESSAGE_CHANNEL = 'message';

export function envelopeOf(frame) {
  if (frame.kind !== 'event' || frame.name !== MESSAGE_CHANNEL || !frame.data || typeof frame.data !== 'object') {
    return null;
  }
  return {
    event: frame.data.event,
    status: frame.data.status,
    data: frame.data.data === undefined ? {} : frame.data.data,
  };
}
