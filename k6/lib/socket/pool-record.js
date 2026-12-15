import encoding from 'k6/encoding';
import { integer, required } from '../runtime/env.js';

// هر کاربر ساخته‌شده یا تازه‌شده یک خط با این نشانه روی console می‌نویسد.
// k6/pool.py همین خط‌ها را از فایل console می‌خواند و در فایل استخر ادغام می‌کند.
// بدنه base64url است تا قالب لاگ k6 (logfmt یا raw یا json) آن را خراب نکند.
export const RECORD_MARK = 'SOCKET_POOL_RECORD:';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function emitRecord(record) {
  const text = JSON.stringify(record);
  console.log(`${RECORD_MARK}${encoding.b64encode(text, 'rawurl')}`);
}

export function poolPhone(index) {
  const base = integer('SOCKET_POOL_PHONE_BASE');
  const span = 1000000000;
  if (index < 0 || base + index >= span) {
    throw new Error('شمارهٔ استخر از بازهٔ نه رقمی بیرون رفت');
  }
  return `+989${String(base + index).padStart(9, '0')}`;
}

export function poolDisplayName(index) {
  const name = `${required('SOCKET_POOL_NAME_PREFIX')}${index}`;
  const runes = Array.from(name).length;
  if (runes < 2 || runes > 64) {
    throw new Error('نام نمایشی استخر باید ۲ تا ۶۴ نویسه باشد');
  }
  return name;
}

export function poolPushToken(index) {
  let value = (integer('SOCKET_POOL_PHONE_BASE') + index * 7919 + 17) >>> 0;
  let token = '';
  for (let position = 0; position < 64; position += 1) {
    value = (Math.imul(value, 1664525) + 1013904223 + position) >>> 0;
    token += ALPHABET[value % ALPHABET.length];
  }
  return token;
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

export function tokenTimes(claims) {
  const issuedAt = nowSeconds();
  const accessExpiresAt = typeof claims.exp === 'number'
    ? claims.exp
    : issuedAt + integer('SOCKET_POOL_ACCESS_TTL_SECONDS');
  return {
    accessExpiresAt,
    refreshExpiresAt: issuedAt + integer('SOCKET_POOL_REFRESH_TTL_SECONDS'),
  };
}
