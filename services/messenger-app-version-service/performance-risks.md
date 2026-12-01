# ریسک‌های عملکردی — messenger-app-version-service

این فهرست ریسک‌های عملکردی مسیر `GET /api/app-version/v1/client/check-update` را بر اساس مستندات منبع ثبت می‌کند.

## 1. خواندن بدون کش `release_artifacts` از PostgreSQL Replica در حالت `updateAvailable: true`

- **توضیح:** در الگوریتم `check-update`، پس از تشخیص `updateAvailable: true`، آرتیفکت انتشار با `GetByReleaseID(latest.id)` مستقیماً از PostgreSQL Replica خوانده می‌شود و هیچ لایهٔ کش Redis ندارد.
- **اثر عملکردی:** هنگام انتشار نسخهٔ جدید (زمانی که بخش بزرگی از کلاینت‌ها نسخهٔ قدیمی دارند)، تمام درخواست‌های `check-update` به استخر اتصال Replica (`max_conns: 25` طبق A.9 در مستند REST) برخورد می‌کنند و می‌توانند باعث صف کشیدن اتصال‌ها، افزایش تأخیر و خطای `500` شوند.
- **پوشش تست:** `PT.MAV.CHK.LOAD.002` و `PT.MAV.CHK.SOAK.001`.
- **منبع:** SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | API-6 §5 و A.9؛ SOURCE: ARCHITECTURE — messenger-app-version-service | commit 76cace7 | §21 (TD-5)

## 2. نبود کش منفی (Cache Penetration) در نبود انتشار `active` برای یک پلتفرم

- **توضیح:** طبق سیاست کش سرویس، حالت «یافت نشد» در Redis ذخیره نمی‌شود. اگر برای یک پلتفرم (یا مقدار نامعتبری مثل `android` با حروف کوچک) هیچ انتشار `active` وجود نداشته باشد، هر درخواست `check-update` به PostgreSQL Replica می‌رسد و پاسخ `200` با `updateAvailable: false` برمی‌گرداند.
- **اثر عملکردی:** در نبود دادهٔ `active` یا ارسال هدر پلتفرم با حروف اشتباه، کش بی‌اثر می‌شود و فشار خواندنی مستقیم روی Replica می‌افتد.
- **منبع:** SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | API-6 §2 و C.2

## 3. نبود `default_query_timeout` روی مسیرهای خواندنی (TD-5)

- **توضیح:** مقدار `postgres.default_query_timeout` (`5s`) در مسیرهای خواندنی فعلی اعمال نمی‌شود؛ repositoryهای خواندنی مستقیماً روی استخر Replica اجرا می‌شوند و تنها لغو context درخواست (یا `server.write_timeout: 15s`) کوئری را متوقف می‌کند.
- **اثر عملکردی:** در صورت کندی یا قفل شدن Replica، goroutineها و اتصال‌های استخر Replica می‌توانند تا سرریز مهلت HTTP اشغال بمانند و استخر `max_conns: 25` را اشباع کنند.
- **پوشش تست:** `PT.MAV.CHK.LOAD.002` و `PT.MAV.CHK.SOAK.001` همراه با نمونه‌گیری `mav_replica`.
- **منبع:** SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | A.8؛ SOURCE: ARCHITECTURE — messenger-app-version-service | commit 76cace7 | §21 (TD-5)
