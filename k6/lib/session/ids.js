import encoding from 'k6/encoding';
import { integer, required } from '../runtime/env.js';

export function phone(index) {
  const base = integer('PHONE_BASE');
  const span = 1000000000;
  const value = ((base + index) % span + span) % span;
  return `+989${String(value).padStart(9, '0')}`;
}

export function emailAddress(index, iteration) {
  const domain = required('EMAIL_DOMAIN');
  return `u${index}n${iteration}@${domain}`;
}

export function displayName(index, iteration) {
  return `qa-${index}-${iteration}`;
}

export function jwtClaims(token) {
  const part = String(token).split('.')[1];
  if (!part) {
    throw new Error('access token شکل JWT ندارد');
  }
  const padded = part.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  const json = encoding.b64decode(`${padded}${pad}`, 'std', 's');
  const claims = JSON.parse(json);
  if (!claims.userId || !claims.deviceId) {
    throw new Error('claimهای userId و deviceId در access token نیستند');
  }
  return claims;
}
