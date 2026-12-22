import { connectionOptions, connectionSummary } from '../../../k6/lib/socket/connection-options.js';
import { connectionPlan, holdConnection, loadUsers } from '../../../k6/lib/socket/connection.js';

// نگه‌داشتن اتصال سوکت: IDENTIFY در پیش‌زمینه به‌عنوان اولین رویداد و سپس HEARTBEAT دوره‌ای.
// کاربر از استخر می‌آید و ورود نمی‌زند. اجرا: k6/run.sh PT.SOCKET.CONN.LOAD.001
const ID = 'PT.SOCKET.CONN.LOAD.001';
const plan = connectionPlan(ID);
loadUsers(plan);

export const options = connectionOptions(ID, plan);

export default function () {
  holdConnection(ID, plan);
}

export function handleSummary(data) {
  return connectionSummary(ID, plan, data);
}
