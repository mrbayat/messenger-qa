# بررسی آپدیت در مسیر داغ کلاینت به‌روز (Cache Hit)

## 1. Scenario ID

`PT.MAV.CHK.LOAD.001`

## 2. Scenario Name

بررسی آپدیت کلاینت به‌روز روی مسیر داغ کش (Cache Hit) زیر بار هدف

## 3. Business Objective

آیا کلاینت‌های به‌روز در استارت‌آپ یا resume اپ، پاسخ «به‌روز هستی» را زیر بار هدف با تأخیر پایین و بدون خطا دریافت می‌کنند؟ این مسیر پرترافیک‌ترین مسیر `messenger-app-version-service` است و کندی یا خطای آن تجربهٔ باز کردن اپ را برای اکثر کاربران مختل می‌کند.

## 4. Description

بازیگر کلاینت موبایل واردشده است که از طریق Gateway اندپوینت `GET /api/app-version/v1/client/check-update` را فراخوانی می‌کند. واحد کار یک درخواست HTTP است. هر کاربر مجازی هدر `X-Platform-Id` (مقدار از env، پیش‌فرض `Android`) و `X-App-Version-Code` بزرگ‌تر یا مساوی آخرین نسخهٔ `active` محیط `qa` (مثلاً `999999`) را ارسال می‌کند. در این مسیر، پس از گرم شدن کلید `app_releases:latest_active:{platform}` در Redis، پاسخ بدون مراجعه به `release_artifacts` و `release_notes` برگردانده می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- هر کاربر مجازی نشست واقعی موبایل از مسیر `D-104` دارد و `Authorization: Bearer <accessToken>` می‌فرستد تا Gateway هدرهای `X-User-ID` و `X-Device-ID` را تزریق کند.
- مقدار `MAV_UP_TO_DATE_VERSION_CODE` در env بزرگ‌تر یا مساوی `versionCode` آخرین انتشار `active` پلتفرم `MAV_PLATFORM_ID` روی محیط `qa` است.
- PostgreSQL Replica و Redis در دسترس هستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل واقعی با `otp/send` و `otp/verify` ساخته می‌شود.
2. اجرای بار: هر کاربر در حلقهٔ closed درخواست `GET /api/app-version/v1/client/check-update` را با `Authorization: Bearer <accessToken>`، `X-Platform-Id` و `X-App-Version-Code` به‌روز ارسال می‌کند.
3. مشاهده: پاسخ HTTP `200` است و بدنهٔ JSON دارای `updateAvailable === false`، `forceUpdate === false` و `latestVersion === null` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `GET /api/app-version/v1/client/check-update` | HTTP | کلاینت به‌روز (`versionCode >= latestVersionCode`) | HTTP `200`، `updateAvailable === false`، `forceUpdate === false`، `latestVersion === null` | SOURCE: REST API Documentation — messenger-app-version-service \| commit 76cace7 \| API-6 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل | ۲۰ | ۲۰ نشست فعال | ورود موبایل (`D-104`) | بله | پیش از پنجره |
| `X-Platform-Id` | یکی در هر درخواست | مقدار `MAV_PLATFORM_ID` (پیش‌فرض `Android`) | env | خیر | داخل تست |
| `X-App-Version-Code` | یکی در هر درخواست | مقدار `MAV_UP_TO_DATE_VERSION_CODE` (پیش‌فرض `999999`) | env | خیر | داخل تست |

هر کاربر در طول steady حلقه می‌زند. تعداد تکرار برابر تعداد درخواست‌های کامل‌شدهٔ همان کاربر در پنجره است. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed (`P-LOOP`) — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، خارج از Latency. منبع: D-106 |
| Data mix | not applicable — همهٔ درخواست‌ها روی مسیر کلاینت به‌روز هستند |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن جمع درخواست‌های HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع و ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

در `check-update` ابتدا آخرین انتشار `active` پلتفرم از کش Redis با کلید `app_releases:latest_active:{platform}` خوانده می‌شود (در miss از PostgreSQL Replica خوانده و با TTL ۴۸ ساعت در Redis ذخیره می‌شود). اگر هیچ انتشار فعالی نباشد یا `clientVersionCode >= latest.versionCode` باشد، پاسخ `200 OK` با `updateAvailable: false`، `forceUpdate: false`، `latestVersion: null`، `artifact: null` و `releaseNotes: null` برگردانده می‌شود. نبود هدر ⇒ `401` و نسخهٔ نامعتبر یا `<= 1` ⇒ `400` با بدنهٔ خالی.

SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | API-6 و C.2

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت HTTP غیر از `200` باشد، timeout شود، اتصال قطع شود، بدنهٔ JSON معتبر نباشد، یا هر یک از شروط `updateAvailable === false`، `forceUpdate === false`، `latestVersion === null` نقض شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد درخواست‌های موفق `check-update` در ثانیه | steady state |
| Latency | زمان هر درخواست HTTP بدون Think time. p50، p95، p99 و max | steady state |
| Error rate | درخواست‌های ناموفق تقسیم بر کل تلاش‌ها | steady state |
| Saturation | نشست `client backend` روی PostgreSQL Replica (`mav_replica`) و `connected_clients` روی Redis (`mav_redis`)، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: `mav_replica <= 20` و `mav_redis <= 40` | پنجره: steady state | منبع: D-106
- صحت زیر بار: تمام پاسخ‌های موفق دارای `updateAvailable === false`، `forceUpdate === false` و `latestVersion === null` هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| messenger-app-version-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | اعتبارسنجی توکن و تزریق هدرهای هویتی | داخل اندازه‌گیری |
| Redis | خواندن کش `app_releases:latest_active:{platform}` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن در cache miss یا نبود انتشار active | داخل اندازه‌گیری |
| PostgreSQL Primary | در مسیر `check-update` استفاده نمی‌شود | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| نشست‌های موبایل ساخته‌شده در آماده‌سازی | پاک‌سازی جدا ندارد؛ اجرای بعدی `PHONE_BASE` را جلو می‌برد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- ۲۰ کاربر مجازی به‌صورت هم‌زمان با نشست مستقل خود در حلقهٔ closed اجرا می‌شوند.
- عملیات `GET` کاملاً idempotent و فقط‌خواندنی است.
- Think time برابر ۱ ثانیه خارج از Latency اندازه‌گیری می‌شود.
- اسکریپت: `services/messenger-app-version-service/scripts/check-update/PT.MAV.CHK.LOAD.001.js`. عددهای اجرا از env می‌آیند (`D-101`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
