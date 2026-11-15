# شاخص سناریو — user-account-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: هر قابلیت Business یک پوشه دارد، نه هر RPC. سطح تماس فقط `UserAccountExternalService` است. سلامت، سرویس داخلی، و مصرف Kafka سناریو ندارند. فهرست بازگشت در [`deferred.md`](deferred.md) است.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. سطح تماس gRPC در [D-110](../../docs/decisions.md) است. هر سناریوی این فهرست `implemented` است.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| PRF | profile | پروفایل: خواندن خود و دیگران، نام نمایشی، نام و بیو | active |
| PRV | privacy | حریم خصوصی خود کاربر | active |
| NTF | notification | پرچم اعلان پوش خود کاربر | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.UAC.PRF.LOAD.001](scenarios/profile/PT.UAC.PRF.LOAD.001.md) | پایداری خواندن پروفایل خود | PRF | LOAD | P0 | implemented | |
| [PT.UAC.PRF.LOAD.002](scenarios/profile/PT.UAC.PRF.LOAD.002.md) | پایداری خواندن پروفایل کاربر دیگر | PRF | LOAD | P0 | implemented | |
| [PT.UAC.PRF.LOAD.003](scenarios/profile/PT.UAC.PRF.LOAD.003.md) | پنهان شدن بیو وقتی هدف مسدود کرده | PRF | LOAD | P1 | implemented | |
| [PT.UAC.PRF.LOAD.004](scenarios/profile/PT.UAC.PRF.LOAD.004.md) | پایداری خواندن نام نمایشی | PRF | LOAD | P1 | implemented | |
| [PT.UAC.PRF.LOAD.005](scenarios/profile/PT.UAC.PRF.LOAD.005.md) | پایداری تغییر نام نمایشی | PRF | LOAD | P1 | implemented | |
| [PT.UAC.PRF.LOAD.006](scenarios/profile/PT.UAC.PRF.LOAD.006.md) | پایداری تغییر بیو | PRF | LOAD | P1 | implemented | |
| [PT.UAC.PRF.STRESS.001](scenarios/profile/PT.UAC.PRF.STRESS.001.md) | چند تغییر نام همزمان برای یک کاربر | PRF | STRESS | P1 | implemented | |
| [PT.UAC.PRF.SOAK.001](scenarios/profile/PT.UAC.PRF.SOAK.001.md) | جایگزینی طولانی نام نمایشی | PRF | SOAK | P1 | implemented | |
| [PT.UAC.PRV.LOAD.001](scenarios/privacy/PT.UAC.PRV.LOAD.001.md) | پایداری خواندن حریم خصوصی | PRV | LOAD | P0 | implemented | |
| [PT.UAC.PRV.LOAD.002](scenarios/privacy/PT.UAC.PRV.LOAD.002.md) | پایداری جایگزینی حریم خصوصی | PRV | LOAD | P1 | implemented | |
| [PT.UAC.PRV.STRESS.001](scenarios/privacy/PT.UAC.PRV.STRESS.001.md) | چند جایگزینی همزمان حریم یک کاربر | PRV | STRESS | P1 | implemented | |
| [PT.UAC.PRV.SOAK.001](scenarios/privacy/PT.UAC.PRV.SOAK.001.md) | جایگزینی طولانی حریم خصوصی | PRV | SOAK | P1 | implemented | |
| [PT.UAC.NTF.LOAD.001](scenarios/notification/PT.UAC.NTF.LOAD.001.md) | پایداری خواندن تنظیم اعلان | NTF | LOAD | P1 | implemented | |
| [PT.UAC.NTF.LOAD.002](scenarios/notification/PT.UAC.NTF.LOAD.002.md) | پایداری جایگزینی پرچم اعلان | NTF | LOAD | P2 | implemented | |
| [PT.UAC.NTF.STRESS.001](scenarios/notification/PT.UAC.NTF.STRESS.001.md) | چند جایگزینی همزمان پرچم یک کاربر | NTF | STRESS | P2 | implemented | |

ستون «مسدود به» برای وضعیت `blocked` شناسهٔ `Q.*` یا `D-*` یا `DECISION_REQUIRED` همان فایل است. برای `ready` خالی است.

اولویت `P0`، `P1`، یا `P2`. نوع یکی از `LOAD`، `STRESS`، `SPIKE`، `SOAK`، `CAPACITY`. وضعیت یکی از `blocked`، `ready`، `implemented`، `retired`.
