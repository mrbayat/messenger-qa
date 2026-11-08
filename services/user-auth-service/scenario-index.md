# شاخص سناریو — user-auth-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: هر قابلیت Business یک پوشه دارد، نه هر Endpoint. برای هر سؤال عملکردی مستقل فقط نوعی آمده که همان سؤال را جواب می‌دهد. پنج نوع برای یک مسیر ساخته نشده است. سلامت، خروج دستگاه، خروج وب، ورود مجدد کاربر موجود، شاخهٔ ۴۰۰ تأیید QR، و job پاکسازی سناریو ندارند. فهرست بازگشت در [`deferred.md`](deferred.md) است. سؤال باز و ریسک در [`open-questions.md`](open-questions.md) و [`performance-risks.md`](performance-risks.md) مانده‌اند.

عدد بار و آستانه در سند محصول نیست و در این فاز وارد نشده است. هر سناریو به‌خاطر `DECISION_REQUIRED` در پروفایل بار یا معیار موفقیت `blocked` است.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| OTP | mobile-login | ورود موبایل با OTP | active |
| QR | web-qr-login | ورود وب با QR | active |
| REF | session-refresh | تازه‌سازی نشست | active |
| EMAIL | email-change | تغییر ایمیل | active |
| CHK | user-lookup | بررسی وجود کاربر | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.UAS.OTP.LOAD.001](scenarios/mobile-login/PT.UAS.OTP.LOAD.001.md) | پایداری ورود اول موبایل | OTP | LOAD | P0 | blocked | DECISION_REQUIRED |
| [PT.UAS.OTP.LOAD.002](scenarios/mobile-login/PT.UAS.OTP.LOAD.002.md) | ارسال تکراری OTP برای یک شماره | OTP | LOAD | P1 | blocked | DECISION_REQUIRED |
| [PT.UAS.QR.LOAD.001](scenarios/web-qr-login/PT.UAS.QR.LOAD.001.md) | پایداری تکمیل ورود وب | QR | LOAD | P0 | blocked | DECISION_REQUIRED |
| [PT.UAS.QR.LOAD.002](scenarios/web-qr-login/PT.UAS.QR.LOAD.002.md) | نظرسنجی وضعیت QR | QR | LOAD | P1 | blocked | DECISION_REQUIRED |
| [PT.UAS.REF.LOAD.001](scenarios/session-refresh/PT.UAS.REF.LOAD.001.md) | پایداری چرخش نشست‌های مستقل | REF | LOAD | P0 | blocked | DECISION_REQUIRED |
| [PT.UAS.REF.LOAD.002](scenarios/session-refresh/PT.UAS.REF.LOAD.002.md) | تکرار refresh داخل پنجرهٔ grace | REF | LOAD | P1 | blocked | DECISION_REQUIRED |
| [PT.UAS.REF.SOAK.001](scenarios/session-refresh/PT.UAS.REF.SOAK.001.md) | چرخش طولانی و انباشت نشست | REF | SOAK | P1 | blocked | DECISION_REQUIRED |
| [PT.UAS.REF.STRESS.001](scenarios/session-refresh/PT.UAS.REF.STRESS.001.md) | ارائهٔ همزمان یک refresh | REF | STRESS | P1 | blocked | DECISION_REQUIRED |
| [PT.UAS.EMAIL.LOAD.001](scenarios/email-change/PT.UAS.EMAIL.LOAD.001.md) | پایداری تغییر ایمیل | EMAIL | LOAD | P2 | blocked | DECISION_REQUIRED |
| [PT.UAS.CHK.LOAD.001](scenarios/user-lookup/PT.UAS.CHK.LOAD.001.md) | پایداری بررسی وجود کاربر | CHK | LOAD | P2 | blocked | DECISION_REQUIRED |

ستون «مسدود به» برای وضعیت `blocked` شناسهٔ `Q.*` یا `DECISION_REQUIRED` همان فایل است. برای `ready` خالی است.

اولویت `P0`، `P1`، یا `P2`. نوع یکی از `LOAD`، `STRESS`، `SPIKE`، `SOAK`، `CAPACITY`. وضعیت یکی از `blocked`، `ready`، `implemented`، `retired`.
