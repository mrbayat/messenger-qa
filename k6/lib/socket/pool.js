import { SharedArray } from 'k6/data';
import { integer, required } from '../runtime/env.js';

// بارگذار استخر برای اسکریپت‌های سوکت. فقط در init context صدا زده شود.
// اسکریپت سوکت ورود نمی‌زند: کاربر را از استخر برمی‌دارد و مستقیم وصل می‌شود.
// کاربری برداشته می‌شود که access آن تا SOCKET_POOL_MIN_VALID_SECONDS دیگر هنوز معتبر باشد.
export function loadPool() {
  return new SharedArray('socket-pool-users', () => {
    const pool = JSON.parse(open(required('SOCKET_POOL_FILE')));
    if (!pool || pool.version !== 1 || !Array.isArray(pool.users)) {
      throw new Error('فایل استخر نسخهٔ ۱ نیست. k6/pool.sh status را ببینید');
    }
    const until = Math.floor(Date.now() / 1000) + integer('SOCKET_POOL_MIN_VALID_SECONDS');
    return pool.users
      .filter((user) => user.accessExpiresAt > until)
      .sort((left, right) => left.index - right.index)
      .map((user) => ({
        index: user.index,
        phone: user.phone,
        userId: user.userId,
        deviceId: user.deviceId,
        accessToken: user.accessToken,
        displayName: user.displayName,
      }));
  });
}

export function requireUsers(users, needed) {
  if (users.length < needed) {
    throw new Error(
      `استخر ${users.length} کاربر معتبر دارد و ${needed} لازم است. ` +
        'k6/pool.sh refresh یا k6/pool.sh grow <تعداد> را اجرا کنید',
    );
  }
}

// کاربر یکتا برای هر VU. دو VU یک کاربر را نمی‌گیرند.
export function userForVu(users, vuIdInTest) {
  const index = vuIdInTest - 1;
  if (index < 0 || index >= users.length) {
    throw new Error(`VU ${vuIdInTest} کاربر استخر ندارد`);
  }
  return users[index];
}
