# پایداری مسدود کردن کاربر تازه

## 1. Scenario ID

`PT.UBS.BLK.LOAD.001`

## 2. Scenario Name

پایداری مسدود کردن یک کاربر تازه زیر بار هدف

## 3. Business Objective

آیا ساخت رابطهٔ مسدودسازی تازه زیر بار هدف پایدار می‌ماند؟ اگر این نوشتن کند یا ناموفق شود، کاربر فکر می‌کند طرف مقابل را مسدود کرده در حالی که رابطه ساخته نشده است.

## 4. Description

هر کاربر مجازی نشست موبایل دارد و در هر تکرار یک `blockedId` تازه را مسدود می‌کند. واحد کار یک `BlockUser` روی جفتی است که هنوز وجود ندارد، تا مسیر درج و رویداد `UserBlocked` اجرا شود. تکرار همان جفت مسیر idempotent است و کلاس این سناریو نیست. شناسهٔ هدف شناسهٔ خود کاربر نیست.

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس gRPC از gateway است. کلاینت metadata `authorization: Bearer <accessToken>` می‌فرستد و `x-user-id` را نمی‌فرستد. `D-108` و `D-104`
- PostgreSQL Primary پاسخ می‌دهد.
- نشست‌ها پیش از پنجره با OTP ساخته شده‌اند.
- جفت هر تکرار پیش از همان فراخوانی در `blocked_user` نیست.
- این شناسه‌ها در سناریوی دیگر استفاده نمی‌شوند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل ساخته می‌شود. `BlockUser` در این گام زده نمی‌شود.
2. اجرای بار: کاربر از gateway یک `blockedId` تازه را مسدود می‌کند، Think time را صبر می‌کند، و با شناسهٔ تازه تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر OK است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `BlockedUserService.BlockUser` | gRPC | جفت تازه؛ metadata `authorization: Bearer` | وضعیت OK و پاسخ خالی | SOURCE: blocked.proto \| version: unversioned \| BlockUser؛ SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §14؛ هویت: D-108 |

ورود OTP در گذردهی این سناریو شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست موبایل | ۲۰ | یک Bearer | OTP در آماده‌سازی | بله | پیش از پنجره |
| `blockedId` | یکی در هر تکرار | رشتهٔ حداکثر ۱۰۰ بایت، بدون نویسهٔ کنترلی، نابرابر با شناسهٔ فراخوان | مصنوعی | بله | داخل تست |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §8 و §14

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را با شناسهٔ تازه تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو مسدودسازی یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — فقط جفت تازه |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

شناسهٔ خالی، بلندتر از ۱۰۰ بایت، یا دارای نویسهٔ کنترلی `INVALID_ARGUMENT` است. مسدود کردن خود `INVALID_ARGUMENT` است. جفت تازه در Primary درج می‌شود. `INSERT … ON CONFLICT DO NOTHING` جفت موجود را موفق برمی‌گرداند و برایش رویداد نمی‌سازد. این سناریو جفت موجود نمی‌فرستد. بعد از OK، `UserBlocked` ناهمگام منتشر می‌شود و `SAdd` ناهمگام به Redis می‌رود. شکست این دو پاسخ را ناموفق نمی‌کند.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §14 و §18 و §19 و §20 و §23

### شرط قبولی این تست

فراخوانی ناموفق است اگر وضعیت غیر از OK باشد، timeout شود، یا اتصال قطع شود. تحویل Kafka و نوشته شدن Redis شرط قبولی نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد `BlockUser`های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، بدون Think time و بدون ساخت نشست. p50، p95، p99، و max | steady state |
| Error rate | فراخوانی‌های ناموفق تقسیم بر فراخوانی‌های انجام‌شده | steady state |
| Saturation | آستانهٔ عددی ندارد. سقف pool در سند معماری این سرویس نیامده است. منبع: D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: آستانهٔ عددی ندارد | پنجره: steady state | منبع: D-106
- صحت زیر بار: پاسخ OK است. ردیف دیتابیس از روی همین RPC دیده نمی‌شود و شرط جدا ندارد

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-blocked-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود gRPC و تزریق `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Primary | درج رابطه | داخل اندازه‌گیری |
| PostgreSQL Replica | در این نوشتن استفاده نمی‌شود | حذف شده |
| Redis | `SAdd` ناهمگام بعد از OK | حاضر و خارج از نتیجه‌گیری |
| Kafka | `UserBlocked` ناهمگام بعد از OK، فقط برای جفت تازه | حاضر و خارج از نتیجه‌گیری |
| user-auth-service | صدور نشست در آماده‌سازی | حذف شده |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §20 و §32.1

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `blocked_user` | API این سناریو آن را پاک نمی‌کند. اجرای بعدی با `PHONE_BASE` تازه شناسهٔ تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- مدل closed است. هر کاربر مجازی فقط شناسه‌های خودش را می‌زند.
- تکرار همان `blockedId` این سناریو را به مسیر بدون درج می‌برد. شناسه به `PHONE_BASE` و شمارهٔ تکرار بسته است.
- Think time خارج از Latency است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101` و `D-108`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۰ | D-106 و D-108 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6 |
