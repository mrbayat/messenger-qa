import { poolOptions, poolSummary } from '../../../k6/lib/socket/pool-options.js';
import * as work from '../../../k6/lib/socket/refresh.js';

// تازه‌سازی توکن کاربرهای استخر سوکت. فقط با k6/pool.sh refresh اجرا می‌شود.
const ID = 'PT.SOCKET.POOL.LOAD.002';

export const options = poolOptions(ID, work.plannedCount(), work.STEPS);

export default function () {
  work.refreshOne();
}

export function handleSummary(data) {
  return poolSummary(ID, data);
}
