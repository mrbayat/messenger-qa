import { loginMobile } from '../session/auth.js';
import { phone } from '../session/ids.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function assertUser(session) {
  if (!UUID_V7.test(session.userId)) {
    throw new Error('شناسهٔ کاربر UUIDv7 با حروف کوچک نیست');
  }
}

export function mobileSessions(count) {
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const session = loginMobile(phone(index));
    assertUser(session);
    items.push({ session });
  }
  return items;
}

export function pairedSessions(count) {
  const items = [];
  for (let index = 0; index < count; index += 1) {
    const reader = loginMobile(phone(index));
    const target = loginMobile(phone(count + index));
    assertUser(reader);
    assertUser(target);
    if (reader.userId === target.userId) {
      throw new Error('خواننده و هدف یکی هستند');
    }
    items.push({
      session: reader,
      targetId: target.userId,
      targetSession: target,
    });
  }
  return items;
}
