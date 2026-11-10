# پایداری تکرار مسدود کردن یک جفت

## 1. Scenario ID

`PT.UBS.BLK.LOAD.002`

## 2. Scenario Name

پایداری تکرار مسدود کردن یک جفت موجود زیر بار هدف

## 3. Business Objective

آیا تلاش مجدد برای مسدود کردن همان جفت، که درج و رویداد تازه ندارد، زیر بار هدف پایدار می‌ماند؟ کندی این مسیر retry کلاینت را پشت یک جفت از قبل ساخته‌شده نگه می‌دارد.

## 4. Description

هر کاربر مجازی یک جفت از پیش ساخته دارد و همان `blockedId` را تکرار می‌کند. واحد کار `BlockUser` روی جفت موجود است. ساخت جفت تازه کلاس `PT.UBS.BLK.LOAD.001` است و این‌جا تکرار نمی‌شود. پاسخ OK خالی است و از روی پاسخ نمی‌شود درج را از تکرار جدا کرد. پیش‌شرط، مسیر را جدا می‌کند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس gRPC از gateway است. metadata `authorization: Bearer <accessToken>` است و `x-user-id` فرستاده نمی‌شود. `D-108` و `D-104`
- PostgreSQL Primary پاسخ می‌دهد.
- پیش از پنجره هر کاربر همان جفت را یک‌بار با موفقیت مسدود کرده است.
- کاربران این جفت را با کاربر سناریوی دیگر شریک نیستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: نشست ساخته می‌شود و یک `BlockUser` موفق برای جفت ثابت زده می‌شود.
2. اجرای بار: کاربر همان `blockedId` را دوباره مسدود می‌کند.
3. مشاهده: وضعیت gRPC برابر OK است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `BlockedUserService.BlockUser` | gRPC | جفت موجود؛ metadata `authorization: Bearer` | وضعیت OK و پاسخ خالی | SOURCE: blocked.proto \| version: unversioned \| BlockUser؛ SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §7 و §14؛ هویت: D-108 |

`BlockUser` آماده‌سازی در گذردهی شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست موبایل | ۲۰ | یک Bearer | OTP در آماده‌سازی | بله | پیش از پنجره |
| جفت مسدود | یکی برای هر کاربر | همان شناسه در همهٔ تکرارها | مصنوعی، یک‌بار پیش از پنجره | بله | پیش از پنجره |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §14

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان جفت را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو تکرار یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — فقط جفت موجود |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

جفت موجود همچنان OK است. رویداد `UserBlocked` برایش ساخته نمی‌شود. `SAdd` ناهمگام بعد از RPC، برای جفت تازه و جفت تکراری، هر دو زمان‌بندی می‌شود. شکست Redis و Kafka پاسخ را ناموفق نمی‌کند.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §19 و §20 و §23

### شرط قبولی این تست

فراخوانی ناموفق است اگر وضعیت غیر از OK باشد، timeout شود، یا اتصال قطع شود. نبودن رویداد تازه از روی پاسخ دیده نمی‌شود و شرط جدا ندارد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تکرارهای موفق در ثانیه | steady state |
| Latency | زمان همان `BlockUser`، بدون Think time و بدون مسدودسازی آماده‌سازی. p50، p95، p99، و max | steady state |
| Error rate | تکرارهای ناموفق تقسیم بر تکرارهای انجام‌شده | steady state |
| Saturation | آستانهٔ عددی ندارد. سقف pool در سند معماری این سرویس نیامده است. منبع: D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: آستانهٔ عددی ندارد | پنجره: steady state | منبع: D-106
- صحت زیر بار: پاسخ OK است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-blocked-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود gRPC و تزریق `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Primary | دیدن جفت موجود داخل تراکنش | داخل اندازه‌گیری |
| PostgreSQL Replica | در این مسیر استفاده نمی‌شود | حذف شده |
| Redis | `SAdd` ناهمگام بعد از OK | حاضر و خارج از نتیجه‌گیری |
| Kafka | برای جفت موجود رویداد ساخته نمی‌شود | حذف شده |
| user-auth-service | صدور نشست در آماده‌سازی | حذف شده |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §19 و §20

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف از پیش ساخته | در این سناریو حذف نمی‌شود. اجرای بعدی شناسهٔ تازه دارد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- اگر آماده‌سازی نتواند جفت را بسازد، پنجره شروع نمی‌شود. مسیر تازه با مسیر تکرار قاطی نمی‌شود.
- Think time خارج از Latency است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101` و `D-108`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۰ | D-106 و D-108 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6 |
