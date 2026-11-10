import { integer } from '../runtime/env.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function pushToken(major, minor) {
  let value = integer('PHONE_BASE') + major * 100003 + minor * 97 + 1;
  let token = '';
  for (let index = 0; index < 64; index += 1) {
    value = (Math.imul(value, 1664525) + 1013904223 + index) >>> 0;
    token += ALPHABET[value % ALPHABET.length];
  }
  return token;
}
