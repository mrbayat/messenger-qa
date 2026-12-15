# شاخص سناریو — تست سوکت

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فضا در [D-112](../docs/decisions.md) است. شناسه‌ها با پیشوند `SOCKET` هستند. دو سناریوی استخر کاربر `implemented` هستند و فقط با `k6/pool.sh` اجرا می‌شوند، نه با `k6/run.sh`. سناریوی خود سوکت تا [`Q.SOCKET.001`](open-questions.md) نوشته نمی‌شود.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| POOL | user-pool | ساخت و نگهداری کاربر واقعی آمادهٔ اتصال سوکت | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.SOCKET.POOL.LOAD.001](scenarios/user-pool/PT.SOCKET.POOL.LOAD.001.md) | ساخت و افزایش استخر کاربر با ورود کامل | POOL | LOAD | P0 | implemented | |
| [PT.SOCKET.POOL.LOAD.002](scenarios/user-pool/PT.SOCKET.POOL.LOAD.002.md) | تازه‌سازی توکن کاربرهای استخر | POOL | LOAD | P1 | implemented | |

معنی ستون‌ها با [`services/_template/scenario-index.md`](../services/_template/scenario-index.md) یکی است.
