# شاخص سناریو — messenger-notification-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: هر قابلیت Business یک پوشه دارد، نه هر Endpoint. برای ذخیرهٔ توکن سه سؤال جدا آمده است: بار هدف، رقابت روی یک ردیف، و جایگزینی طولانی. سلامت و مصرف Kafka سناریو ندارند. فهرست بازگشت در [`deferred.md`](deferred.md) است.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. سطح تماس gRPC در [D-109](../../docs/decisions.md) است. هر سه سناریو `implemented` هستند.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| TOK | push-token | ثبت و جایگزینی توکن پوش کاربر | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.MNS.TOK.LOAD.001](scenarios/push-token/PT.MNS.TOK.LOAD.001.md) | پایداری ثبت توکن پوش | TOK | LOAD | P0 | implemented | |
| [PT.MNS.TOK.STRESS.001](scenarios/push-token/PT.MNS.TOK.STRESS.001.md) | چند ثبت همزمان برای یک کاربر | TOK | STRESS | P1 | implemented | |
| [PT.MNS.TOK.SOAK.001](scenarios/push-token/PT.MNS.TOK.SOAK.001.md) | جایگزینی طولانی توکن پوش | TOK | SOAK | P1 | implemented | |
