import { required } from '../runtime/env.js';

// روش رساندن توکن هنگام upgrade سوکت. سرویس سوکت خودش JWT را نمی‌خواند؛
// APISIX توکن را بررسی می‌کند و هدرهای X-User-* را می‌گذارد. اینکه کلاینت
// توکن را به APISIX چطور می‌دهد در مخزن سوکت نیست. Q.SOCKET.007
//
//   bearer-header   هدر Authorization: Bearer <accessToken>  (پیش‌فرض)
//   query           پارامتر query با نام SOCKET_TOKEN_QUERY_PARAM
//   direct-headers  اتصال مستقیم به سرویس سوکت، بدون APISIX، با همان هدرهایی که APISIX می‌سازد.
//                   فقط برای qa وقتی درگاه سوکت مستقیم در دسترس است. اعتبار JWT را هیچ‌کس نمی‌سنجد.
//
// SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.2 و §9
const MODES = ['bearer-header', 'query', 'direct-headers'];

export function authMode() {
  const mode = required('SOCKET_AUTH_MODE');
  if (!MODES.includes(mode)) {
    throw new Error(`SOCKET_AUTH_MODE باید یکی از ${MODES.join('، ')} باشد`);
  }
  return mode;
}

// هدرها و query لازم برای upgrade همین کاربر استخر.
export function handshakeFor(user) {
  const mode = authMode();
  if (mode === 'bearer-header') {
    return { headers: { Authorization: `Bearer ${user.accessToken}` }, query: {} };
  }
  if (mode === 'query') {
    return { headers: {}, query: { [required('SOCKET_TOKEN_QUERY_PARAM')]: user.accessToken } };
  }
  // همان شکل هدرهای BuildSessionFromHeaders. نام نمایشی توکن موبایل شمارهٔ تلفن است.
  return {
    headers: {
      'X-User-Id': user.userId,
      'X-Device-Id': user.deviceId,
      'X-User-Role': 'user.mobile',
      'X-Platform-Id': 'Android',
      'X-User-Display-Name': user.phone,
      'X-Real-Ip': required('SOCKET_DIRECT_REAL_IP'),
      'X-Token-Expire-Time': String(user.accessExpiresAt),
    },
    query: {},
  };
}
