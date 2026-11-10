import { loginMobile } from '../session/auth.js';
import { phone } from '../session/ids.js';

export function mobileSessions(count) {
  const items = [];
  for (let index = 0; index < count; index += 1) {
    items.push({ session: loginMobile(phone(index)) });
  }
  return items;
}
