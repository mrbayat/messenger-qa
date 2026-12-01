# دریافت کامل کانفیگ فعال (Full Payload)

## 1. Scenario ID

`PT.MAC.CFG.LOAD.001`

## 2. Scenario Name

دریافت کامل کانفیگ فعال کلاینت (Full Payload) زیر بار هدف

## 3. Business Objective

آیا کلاینت‌های پیام‌رسان زیر بار هدف می‌توانند کانفیگ فعال کامل (`config_json`) را با تأخیر پایین و بدون خطا دریافت کنند؟ این مسیر هنگام استارت‌آپ سرد یا پس از انتشار نسخهٔ جدید کانفیگ توسط تمام کلاینت‌ها صدا زده می‌شود.

## 4. Description

بازیگر کلاینت واردشده است و از طریق Gateway متد gRPC `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig` را با `if_none_match_version: 0` و metadata `x-client-platform` (مقدار از env، پیش‌فرض `android`) فراخوانی می‌کند. واحد کار یک فراخوانی gRPC است. در هر تکرار، کل payload `config_json` همراه با `version`، `etag` و `platform` برگردانده می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت metadataهای `authorization: Bearer <accessToken>` و `x-client-platform` را می‌فرستد و `x-user-id` را Gateway تزریق می‌کند (`D-104` و `D-111`).
- روی محیط `qa` برای پلتفرم `MAC_CLIENT_PLATFORM` یک bundle فعال (`status = 'published'`) وجود دارد (`Q.MAC.001`).
- PostgreSQL Replica و Redis در دسترس هستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل واقعی با `otp/send` و `otp/verify` ساخته می‌شود.
2. اجرای بار: هر کاربر در حلقهٔ closed متد `GetActiveClientConfig` را با `if_none_match_version: 0` و metadata `x-client-platform` فراخوانی می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است و پاسخ دارای `not_modified === false`، `version > 0`، `etag` غیرخالی، `platform` مطابق پلتفرم نرمال‌شده و `config_json` غیرخالی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig` | gRPC | `if_none_match_version: 0` و `x-client-platform` معتبر | `OK`، `not_modified === false`، `version > 0`، `etag` و `config_json` غیرخالی | SOURCE: `client_config.proto` \| ClientConfigService |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل | ۲۰ | ۲۰ نشست فعال | ورود موبایل (`D-104`) | بله | پیش از پنجره |
| `x-client-platform` | یکی در هر RPC | مقدار `MAC_CLIENT_PLATFORM` (پیش‌فرض `android`) | env | خیر | داخل تست |
| `if_none_match_version` | یکی در هر RPC | `0` | ثابت | خیر | داخل تست |

هر کاربر در طول steady حلقه می‌زند. تعداد تکرار برابر تعداد فراخوانی‌های کامل‌شدهٔ همان کاربر در پنجره است. منبع: D-106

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
| Data mix | not applicable — همهٔ درخواست‌ها دریافت کامل کانفیگ برای `MAC_CLIENT_PLATFORM` هستند |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن جمع درخواست‌های HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع و ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

سرویس ابتدا `x-user-id` را در interceptor احراز هویت و `x-client-platform` را در handler بررسی و به حروف کوچک نرمال می‌کند. سپس bundle فعال پلتفرم را از Redis می‌خواند و در صورت miss یا خطا (fail-open) از PostgreSQL Replica می‌خواند و در Redis با TTL ۲۴ ساعت ذخیره می‌کند. چون `if_none_match_version` برابر `0` است، `not_modified: false` به همراه `etag`، `version`، `platform`، `published_at` و `config_json` برگردانده می‌شود.

SOURCE: `client_config.proto`؛ `src/internal/application/clientconfig/get_active.go`

### شرط قبولی این تست

فراخوانی ناموفق است اگر وضعیت gRPC غیر از `OK` باشد، timeout شود، اتصال قطع شود، یا هر یک از شروط `not_modified === false`، `version > 0`، غیرخالی بودن `etag`، تطابق `platform` و غیرخالی بودن `config_json` نقض شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد RPCهای موفق `GetActiveClientConfig` در ثانیه | steady state |
| Latency | زمان هر RPC بدون Think time. p50، p95، p99 و max | steady state |
| Error rate | فراخوانی‌های ناموفق تقسیم بر کل تلاش‌ها | steady state |
| Saturation | نشست `client backend` روی PostgreSQL Replica (`mac_replica`) و `connected_clients` روی Redis (`mac_redis`)، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: `mac_replica <= 32` و `mac_redis <= 40` | پنجره: steady state | منبع: D-106
- صحت زیر بار: تمام پاسخ‌های موفق دارای `not_modified === false`، `version > 0`، `etag` غیرخالی، `platform` مطابق پلتفرم نرمال‌شده و `config_json` غیرخالی هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| messenger-app-config-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | اعتبارسنجی توکن، تزریق `x-user-id` و مسیریابی gRPC | داخل اندازه‌گیری |
| Redis | خواندن کش bundle فعال پلتفرم | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن در cache miss یا fail-open | داخل اندازه‌گیری |
| PostgreSQL Primary | در مسیر `GetActiveClientConfig` استفاده نمی‌شود | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| نشست‌های موبایل ساخته‌شده در آماده‌سازی | پاک‌سازی جدا ندارد؛ اجرای بعدی `PHONE_BASE` را جلو می‌برد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- ۲۰ کاربر مجازی به‌صورت هم‌زمان با نشست مستقل خود در حلقهٔ closed اجرا می‌شوند.
- عملیات فقط‌خواندنی و idempotent است.
- Think time برابر ۱ ثانیه خارج از Latency اندازه‌گیری می‌شود.
- اسکریپت: `services/messenger-app-config-service/scripts/client-config/PT.MAC.CFG.LOAD.001.js`. عددهای اجرا از env می‌آیند (`D-101` و `D-111`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 و D-111 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
