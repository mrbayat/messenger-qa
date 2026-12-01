# شاخص سناریو — messenger-app-version-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: فقط قابلیت `check-update` (`GET /api/app-version/v1/client/check-update`) در محدوده است. اندپوینت‌های ادمین (`POST/GET/PATCH /releases`) و `GET /health` خارج از محدودهٔ این فاز هستند.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. هر سه سناریو `implemented` هستند.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| CHK | check-update | بررسی وجود به‌روزرسانی اپ موبایل | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.MAV.CHK.LOAD.001](scenarios/check-update/PT.MAV.CHK.LOAD.001.md) | بررسی آپدیت در مسیر داغ کلاینت به‌روز (Cache Hit) | CHK | LOAD | P0 | implemented | |
| [PT.MAV.CHK.LOAD.002](scenarios/check-update/PT.MAV.CHK.LOAD.002.md) | بررسی آپدیت در مسیر آپدیت موجود (فشار روی Replica) | CHK | LOAD | P0 | implemented | |
| [PT.MAV.CHK.SOAK.001](scenarios/check-update/PT.MAV.CHK.SOAK.001.md) | پایداری طولانی‌مدت بررسی آپدیت در مسیر آپدیت موجود | CHK | SOAK | P1 | implemented | |
