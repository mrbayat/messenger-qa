import { integer } from '../runtime/env.js';

export function targetId(prefix, major, minor) {
  return `qa-${prefix}-${integer('PHONE_BASE')}-${major}-${minor}`;
}
