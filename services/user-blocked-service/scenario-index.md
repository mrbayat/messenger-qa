# شاخص سناریو — user-blocked-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: هر قابلیت Business یک پوشه دارد، نه هر RPC. برای هر سؤال عملکردی مستقل فقط نوعی آمده که همان سؤال را جواب می‌دهد. پنج نوع برای یک مسیر ساخته نشده است. سلامت و فرمان Kafka سناریو ندارند. فهرست بازگشت در [`deferred.md`](deferred.md) است. سؤال باز و ریسک در [`open-questions.md`](open-questions.md) و [`performance-risks.md`](performance-risks.md) مانده‌اند.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. تماس gRPC از gateway است. `D-108`. هر سناریوی این فهرست `implemented` است.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| BLK | block-user | مسدود کردن کاربر | active |
| LST | list-blocked | خواندن فهرست مسدودشده‌ها | active |
| UNB | unblock-user | رفع مسدودیت | active |
| RPT | report-user | گزارش کاربر | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.UBS.BLK.LOAD.001](scenarios/block-user/PT.UBS.BLK.LOAD.001.md) | پایداری مسدود کردن کاربر تازه | BLK | LOAD | P0 | implemented | |
| [PT.UBS.BLK.LOAD.002](scenarios/block-user/PT.UBS.BLK.LOAD.002.md) | پایداری تکرار مسدود کردن یک جفت | BLK | LOAD | P1 | implemented | |
| [PT.UBS.BLK.STRESS.001](scenarios/block-user/PT.UBS.BLK.STRESS.001.md) | مسدود کردن همزمان یک جفت | BLK | STRESS | P1 | implemented | |
| [PT.UBS.BLK.SOAK.001](scenarios/block-user/PT.UBS.BLK.SOAK.001.md) | درج طولانی رابطهٔ مسدودسازی | BLK | SOAK | P1 | implemented | |
| [PT.UBS.LST.LOAD.001](scenarios/list-blocked/PT.UBS.LST.LOAD.001.md) | پایداری خواندن فهرست مسدودشده‌ها | LST | LOAD | P0 | implemented | |
| [PT.UBS.UNB.LOAD.001](scenarios/unblock-user/PT.UBS.UNB.LOAD.001.md) | پایداری رفع مسدودیت | UNB | LOAD | P1 | implemented | |
| [PT.UBS.UNB.STRESS.001](scenarios/unblock-user/PT.UBS.UNB.STRESS.001.md) | رفع همزمان یک مسدودیت | UNB | STRESS | P1 | implemented | |
| [PT.UBS.RPT.LOAD.001](scenarios/report-user/PT.UBS.RPT.LOAD.001.md) | پایداری گزارش کاربر | RPT | LOAD | P2 | implemented | |
| [PT.UBS.RPT.STRESS.001](scenarios/report-user/PT.UBS.RPT.STRESS.001.md) | گزارش همزمان یک جفت | RPT | STRESS | P1 | implemented | |

ستون «مسدود به» برای وضعیت `blocked` شناسهٔ `Q.*` یا `DECISION_REQUIRED` همان فایل است. برای `ready` خالی است.

اولویت `P0`، `P1`، یا `P2`. نوع یکی از `LOAD`، `STRESS`، `SPIKE`، `SOAK`، `CAPACITY`. وضعیت یکی از `blocked`، `ready`، `implemented`، `retired`.
