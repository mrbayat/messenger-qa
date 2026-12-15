import { poolOptions, poolSummary } from '../../../k6/lib/socket/pool-options.js';
import * as work from '../../../k6/lib/socket/onboarding.js';

// ساخت یا افزایش استخر کاربر سوکت. فقط با k6/pool.sh grow اجرا می‌شود.
const ID = 'PT.SOCKET.POOL.LOAD.001';

export const options = poolOptions(ID, work.plannedCount(), work.STEPS);

export default function () {
  work.onboard(ID);
}

export function handleSummary(data) {
  return poolSummary(ID, data);
}
