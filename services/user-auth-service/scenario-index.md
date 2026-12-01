# شاخص سناریو — user-auth-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: هر قابلیت Business یک پوشه دارد، نه هر Endpoint. برای هر سؤال عملکردی مستقل فقط نوعی آمده که همان سؤال را جواب می‌دهد. پنج نوع برای یک مسیر ساخته نشده است. سلامت و job پاکسازی سناریو ندارند. فهرست بازگشت در [`deferred.md`](deferred.md) است. سؤال باز و ریسک در [`open-questions.md`](open-questions.md) و [`performance-risks.md`](performance-risks.md) مانده‌اند.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. هر سناریوی این فهرست `implemented` است.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| OTP | mobile-login | ورود موبایل با OTP | active |
| QR | web-qr-login | ورود وب با QR | active |
| REF | session-refresh | تازه‌سازی نشست | active |
| EMAIL | email-change | تغییر ایمیل | active |
| CHK | user-lookup | بررسی وجود کاربر | active |
| DLO | device-logout | خروج یک دستگاه | active |
| WLO | web-logout | خروج نشست وب | active |
| MLO | mobile-logout | خروج کامل موبایل | active |
| 2FA | two-step | تأیید دومرحله‌ای | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.UAS.OTP.LOAD.001](scenarios/mobile-login/PT.UAS.OTP.LOAD.001.md) | پایداری ورود اول موبایل | OTP | LOAD | P0 | implemented | |
| [PT.UAS.OTP.LOAD.002](scenarios/mobile-login/PT.UAS.OTP.LOAD.002.md) | ارسال تکراری OTP برای یک شماره | OTP | LOAD | P1 | implemented | |
| [PT.UAS.OTP.LOAD.003](scenarios/mobile-login/PT.UAS.OTP.LOAD.003.md) | پایداری ورود مجدد کاربر موجود | OTP | LOAD | P1 | implemented | |
| [PT.UAS.QR.LOAD.001](scenarios/web-qr-login/PT.UAS.QR.LOAD.001.md) | پایداری تکمیل ورود وب | QR | LOAD | P0 | implemented | |
| [PT.UAS.QR.LOAD.002](scenarios/web-qr-login/PT.UAS.QR.LOAD.002.md) | نظرسنجی وضعیت QR | QR | LOAD | P1 | implemented | |
| [PT.UAS.QR.LOAD.003](scenarios/web-qr-login/PT.UAS.QR.LOAD.003.md) | رد شدن تأیید QR روی سقف دستگاه ثانویه | QR | LOAD | P1 | implemented | |
| [PT.UAS.REF.LOAD.001](scenarios/session-refresh/PT.UAS.REF.LOAD.001.md) | پایداری چرخش نشست‌های مستقل | REF | LOAD | P0 | implemented | |
| [PT.UAS.REF.LOAD.002](scenarios/session-refresh/PT.UAS.REF.LOAD.002.md) | تکرار refresh داخل پنجرهٔ grace | REF | LOAD | P1 | implemented | |
| [PT.UAS.REF.SOAK.001](scenarios/session-refresh/PT.UAS.REF.SOAK.001.md) | چرخش طولانی و انباشت نشست | REF | SOAK | P1 | implemented | |
| [PT.UAS.REF.STRESS.001](scenarios/session-refresh/PT.UAS.REF.STRESS.001.md) | ارائهٔ همزمان یک refresh | REF | STRESS | P1 | implemented | |
| [PT.UAS.EMAIL.LOAD.001](scenarios/email-change/PT.UAS.EMAIL.LOAD.001.md) | پایداری تغییر ایمیل | EMAIL | LOAD | P2 | implemented | |
| [PT.UAS.CHK.LOAD.001](scenarios/user-lookup/PT.UAS.CHK.LOAD.001.md) | پایداری بررسی وجود کاربر | CHK | LOAD | P2 | implemented | |
| [PT.UAS.DLO.LOAD.001](scenarios/device-logout/PT.UAS.DLO.LOAD.001.md) | پایداری خروج یک دستگاه از موبایل | DLO | LOAD | P1 | implemented | |
| [PT.UAS.WLO.LOAD.001](scenarios/web-logout/PT.UAS.WLO.LOAD.001.md) | پایداری خروج نشست وب | WLO | LOAD | P1 | implemented | |
| [PT.UAS.MLO.LOAD.001](scenarios/mobile-logout/PT.UAS.MLO.LOAD.001.md) | پایداری خروج کامل موبایل | MLO | LOAD | P1 | implemented | |
| [PT.UAS.2FA.LOAD.001](scenarios/two-step/PT.UAS.2FA.LOAD.001.md) | پایداری فعال‌سازی و به‌روزرسانی تأیید دومرحله‌ای | 2FA | LOAD | P1 | implemented | |
| [PT.UAS.2FA.LOAD.002](scenarios/two-step/PT.UAS.2FA.LOAD.002.md) | پایداری غیرفعال‌سازی تأیید دومرحله‌ای | 2FA | LOAD | P1 | implemented | |
| [PT.UAS.2FA.LOAD.003](scenarios/two-step/PT.UAS.2FA.LOAD.003.md) | پایداری تکمیل ورود موبایل با تأیید دومرحله‌ای | 2FA | LOAD | P0 | implemented | |

ستون «مسدود به» برای وضعیت `blocked` شناسهٔ `Q.*` یا `DECISION_REQUIRED` همان فایل است. برای `ready` خالی است.

اولویت `P0`، `P1`، یا `P2`. نوع یکی از `LOAD`، `STRESS`، `SPIKE`، `SOAK`، `CAPACITY`. وضعیت یکی از `blocked`، `ready`، `implemented`، `retired`.
