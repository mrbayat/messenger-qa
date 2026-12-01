# بررسی آپدیت در مسیر آپدیت موجود (فشار روی Replica)

## 1. Scenario ID

`PT.MAV.CHK.LOAD.002`

## 2. Scenario Name

بررسی آپدیت در مسیر آپدیت موجود (خواندن بدون کش `release_artifacts` از PostgreSQL Replica) زیر بار هدف

## 3. Business Objective

آیا هنگام وجود نسخهٔ جدیدتر (`updateAvailable: true`)، مسیر `check-update` زیر بار هدف بدون اشباع استخر اتصال PostgreSQL Replica و بدون افزایش تأخیر پاسخ می‌دهد؟ چون خواندن `release_artifacts` کش ندارد، این مسیر گلوگاه اصلی سرویس پس از انتشار نسخهٔ جدید است.

## 4. Description

بازیگر کلاینت موبایل واردشده است که از طریق Gateway اندپوینت `GET /api/app-version/v1/client/check-update` را فراخوانی می‌کند. واحد کار یک درخواست HTTP است. هر کاربر مجازی هدر `X-Platform-Id` (مقدار از env، پیش‌فرض `Android`) و `X-App-Version-Code` عددی معتبر، بزرگ‌تر از `1` و کمتر از آخرین نسخهٔ `active` محیط `qa` (مثلاً `2`) را ارسال می‌کند. در این مسیر، هر درخواست علاوه بر کش `latest_active` و `release_notes`، یک کوئری مستقیم بدون کش به جدول `release_artifacts` روی PostgreSQL Replica می‌زند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- روی محیط `qa` حداقل یک انتشار با وضعیت `active` و `versionCode > MAV_OUTDATED_VERSION_CODE` برای پلتفرم `MAV_PLATFORM_ID` وجود دارد (`Q.MAV.001`).
- هر کاربر مجازی نشست واقعی موبایل از مسیر `D-104` دارد و `Authorization: Bearer <accessToken>` می‌فرستد تا Gateway هدرهای `X-User-ID` و `X-Device-ID` را تزریق کند.
- PostgreSQL Replica و Redis در دسترس هستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل واقعی با `otp/send` و `otp/verify` ساخته می‌شود.
2. اجرای بار: هر کاربر در حلقهٔ closed درخواست `GET /api/app-version/v1/client/check-update` را با `Authorization: Bearer <accessToken>`، `X-Platform-Id` و `X-App-Version-Code` قدیمی ارسال می‌کند.
3. مشاهده: پاسخ HTTP `200` است و بدنهٔ JSON دارای `updateAvailable === true`، `typeof forceUpdate === 'boolean'`، و `latestVersion.versionCode` و `latestVersion.versionName` معتبر است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `GET /api/app-version/v1/client/check-update` | HTTP | کلاینت نیازمند آپدیت (`1 < versionCode < latestVersionCode`) | HTTP `200`، `updateAvailable === true`، `typeof forceUpdate === 'boolean'`، وجود `latestVersion.versionCode` و `latestVersion.versionName` | SOURCE: REST API Documentation — messenger-app-version-service \| commit 76cace7 \| API-6 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل | ۲۰ | ۲۰ نشست فعال | ورود موبایل (`D-104`) | بله | پیش از پنجره |
| `X-Platform-Id` | یکی در هر درخواست | مقدار `MAV_PLATFORM_ID` (پیش‌فرض `Android`) | env | خیر | داخل تست |
| `X-App-Version-Code` | یکی در هر درخواست | مقدار `MAV_OUTDATED_VERSION_CODE` (پیش‌فرض `2`، بزرگ‌تر از `1` و کمتر از آخرین نسخهٔ `active`) | env | خیر | داخل تست |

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
| Data mix | not applicable — همهٔ درخواست‌ها روی مسیر آپدیت موجود هستند |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن جمع درخواست‌های HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع و ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

وقتی `clientVersionCode < latest.versionCode` باشد، `updateAvailable = true` و `forceUpdate = latest.isMandatory || clientVersionCode < latest.minSupportedCode` محاسبه می‌شود. سپس آرتیفکت انتشار بدون کش از PostgreSQL Replica خوانده می‌شود و یادداشت انتشار برای locale ثابت `fa` از Redis (و در miss از Replica) خوانده می‌شود. پاسخ `200 OK` شامل `latestVersion` (با `versionCode` و `versionName`)، `artifact` (یا `null`) و `releaseNotes` (یا `null`) است.

SOURCE: REST API Documentation — messenger-app-version-service | commit 76cace7 | API-6

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت HTTP غیر از `200` باشد، timeout شود، اتصال قطع شود، بدنهٔ JSON معتبر نباشد، یا هر یک از شروط `updateAvailable === true`، `typeof forceUpdate === 'boolean'`، عدد بودن `latestVersion.versionCode` و غیرخالی بودن `latestVersion.versionName` نقض شود.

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
- صحت زیر بار: تمام پاسخ‌های موفق دارای `updateAvailable === true`، `typeof forceUpdate === 'boolean'`، و `latestVersion.versionCode` و `latestVersion.versionName` معتبر هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| messenger-app-version-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | اعتبارسنجی توکن و تزریق هدرهای هویتی | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن بدون کش `release_artifacts` و خواندن در cache miss | داخل اندازه‌گیری |
| Redis | خواندن کش `app_releases:latest_active:{platform}` و `release_notes:{id}:fa` | داخل اندازه‌گیری |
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
- اسکریپت: `services/messenger-app-version-service/scripts/check-update/PT.MAV.CHK.LOAD.002.js`. عددهای اجرا از env می‌آیند (`D-101`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
