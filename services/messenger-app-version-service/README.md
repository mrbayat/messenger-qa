# messenger-app-version-service

## مسئولیت سرویس

`messenger-app-version-service` مرجع واحد نسخه‌های منتشرشدهٔ اپلیکیشن موبایل مسنجر است و دو نقش دارد:

- **Release Registry**: نگهداری متادیتای انتشارها (`app_releases`)، آرتیفکت قابل دانلود (`release_artifacts`) و یادداشت‌های انتشار چندزبانه (`release_notes`).
- **Update Decision Engine**: پاسخ به اپ موبایل روی `GET /api/app-version/v1/client/check-update` برای تعیین وجود نسخهٔ جدید (`updateAvailable`) و اجباری بودن آن (`forceUpdate`).

SOURCE: ARCHITECTURE — messenger-app-version-service | commit 76cace7 | §1.1

## مرزها و محدودهٔ این فاز

- **داخل محدوده:** فقط اندپوینت کلاینت `GET /api/app-version/v1/client/check-update`.
- **خارج از محدوده:** اندپوینت‌های ادمین (`POST/GET/PATCH /api/app-version/v1/releases*`) و `GET /health`.
- سرویس فایل نصب (APK/IPA) را میزبانی نمی‌کند و فقط `downloadUrl` برمی‌گرداند.
- احراز هویت واقعی کلاینت در سرویس انجام نمی‌شود؛ Gateway توکن Bearer کاربر را اعتبارسنجی می‌کند و هدرهای هویتی (`X-User-ID`، `X-Device-ID`) را تزریق/بازنویسی می‌کند.
- هیچ Kafka یا صف رویداد در مسیر اجرا وجود ندارد.

SOURCE: ARCHITECTURE — messenger-app-version-service | commit 76cace7 | §1.2؛ SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | A.5 و API-6

## قرارداد `check-update`

- **مسیر:** `GET /api/app-version/v1/client/check-update`
- **هدرهای الزامی در سرویس:** `X-User-ID`، `X-Device-ID`، `X-Platform-Id` (`Android` یا `IOS`، حساس به حروف)، `X-App-Version-Code` (عدد صحیح بزرگ‌تر از `1`).
- **پاسخ `200 OK`:** JSON شامل `updateAvailable`، `forceUpdate`، `latestVersion`، `artifact` و `releaseNotes` (فقط locale ثابت `fa`).
- **خطاها:** بدنهٔ همهٔ پاسخ‌های `4xx`/`5xx` خالی است. نبود هدر ⇒ `401`؛ `X-App-Version-Code` نامعتبر یا `<= 1` ⇒ `400`؛ خطای زیرساخت ⇒ `500`.

SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | A.6 و API-6

## وابستگی‌ها در مسیر `check-update`

- **Redis (`pool_size: 50`، `cache_ttl: 48h`):** کش `app_releases:latest_active:{platform}` و `release_notes:{release_id}:fa`. سیاست Redis در خطا fail-open است.
- **PostgreSQL Replica (`max_conns: 25`):** خواندن آخرین انتشار `active` در cache miss، خواندن بدون کش `release_artifacts` در حالت `updateAvailable: true`، و خواندن `release_notes` در cache miss.
- **PostgreSQL Primary (`max_conns: 15`):** در مسیر `check-update` استفاده نمی‌شود.

SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | A.9 (max_conns و pool_size)؛ SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | API-6 و C.2

## قواعد مؤثر بر بار

- وقتی کلاینت به‌روز است (`clientVersionCode >= latest.versionCode`) و کلید `app_releases:latest_active:{platform}` در Redis گرم باشد، درخواست فقط با یک خواندن Redis پاسخ می‌گیرد و به PostgreSQL نمی‌رسد.
- وقتی `updateAvailable: true` است، خواندن `release_artifacts` همیشه مستقیم به PostgreSQL Replica می‌رود (کش ندارد).
- `rolloutPercentage` در تصمیم‌گیری `check-update` استفاده نمی‌شود.
- هیچ Rate Limit داخلی در سرویس پیاده نشده است و `postgres.default_query_timeout` روی مسیرهای خواندنی فعلی اعمال نمی‌شود (TD-5).

SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | A.8، A.9 و API-6

## مستندات منبع

- [`source/REST_API.md`](source/REST_API.md)
- [`source/ARCHITECTURE.md`](source/ARCHITECTURE.md)