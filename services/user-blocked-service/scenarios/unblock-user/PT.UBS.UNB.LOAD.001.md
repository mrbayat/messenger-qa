# پایداری رفع مسدودیت

## 1. Scenario ID

`PT.UBS.UNB.LOAD.001`

## 2. Scenario Name

پایداری رفع یک مسدودیت موجود

## 3. Business Objective

آیا برداشتن یک رابطهٔ موجود زیر نرخ هدف پایدار می‌ماند و `alreadyUnblocked` را false برمی‌گرداند؟ اگر این مسیر کند یا اشتباه گزارش شود، کاربر نمی‌تواند گفتگو با کسی را که خودش مسدود کرده دوباره باز کند.

## 4. Description

هر کار یک `UnblockUser` روی جفتی است که پیش از آن ساخته شده است. تکرار همان جفت `alreadyUnblocked: true` است و کلاس این سناریو نیست. واحد کار یک رفع مسدودیت واقعی است، نه تلاش مجدد روی جفت غایب.

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس gRPC از gateway است. metadata `authorization: Bearer <accessToken>` است و `x-user-id` فرستاده نمی‌شود. `D-108` و `D-104`
- PostgreSQL Primary پاسخ می‌دهد.
- پیش از هر کار، همان کاربر آن `blockedId` را با موفقیت مسدود کرده و هنوز رفع نکرده است.
- هر جفت فقط یک‌بار در پنجره رفع می‌شود.
- جفت‌ها با سناریوی دیگر شریک نیستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کار یک نشست ساخته می‌شود و `BlockUser` همان جفت OK می‌شود.
2. اجرای بار: هر ورود کار یک `UnblockUser` روی جفت آمادهٔ خودش است. کار تکرار نمی‌شود.
3. مشاهده: وضعیت OK است و `alreadyUnblocked` برابر false است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `BlockedUserService.UnblockUser` | gRPC | جفت موجود | وضعیت OK و `alreadyUnblocked` برابر false | SOURCE: blocked.proto \| version: unversioned \| UnblockUser؛ SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §14؛ هویت: D-108 |

`BlockUser` آماده‌سازی در گذردهی شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست و جفت | ۲۱۰ | یک رفع برای هر جفت | OTP و سپس `BlockUser` در آماده‌سازی | بله | پیش از پنجره |

شمار شروع‌شده ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. منبع: D-106

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §6 و §14

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر رفع یک کار یک‌باره است و تکرارش مسیر `alreadyUnblocked` است. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | not applicable — هر جفت یک رفع دارد |
| Data mix | not applicable — فقط جفت موجود |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

رفع جفت موجود ردیف را از Primary حذف می‌کند و `alreadyUnblocked` برابر false است. نبود ردیف هم OK است و `alreadyUnblocked` برابر true. حذف صفرردیف پیش از پاسخ به همین پرچم تبدیل می‌شود و `ErrUserNotBlocked` به کلاینت برنمی‌گردد. رویداد `UserUnblocked` بعد از حذف واقعی ناهمگام است. شکست کش و Kafka پاسخ را ناموفق نمی‌کند.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §12 و §14 و §19 و §20 و §23

### شرط قبولی این تست

فراخوانی ناموفق است اگر وضعیت غیر از OK باشد، `alreadyUnblocked` برابر true باشد، timeout شود، یا اتصال قطع شود. true برای این کلاس یعنی ردیف پیش از فراخوانی نبوده و پیش‌شرط خراب شده است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد رفع‌های موفق در ثانیه | steady state |
| Latency | زمان همان `UnblockUser`، بدون ساخت نشست و بدون `BlockUser` آماده‌سازی. p50، p95، p99، و max | steady state |
| Error rate | رفع‌های ناموفق تقسیم بر رفع‌های انجام‌شده | steady state |
| Saturation | آستانهٔ عددی ندارد. سقف pool در سند معماری این سرویس نیامده است. منبع: D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: آستانهٔ عددی ندارد | پنجره: steady state | منبع: D-106
- صحت زیر بار: `alreadyUnblocked` برای جفت آماده false است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-blocked-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود gRPC و تزریق `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Primary | حذف ردیف | داخل اندازه‌گیری |
| PostgreSQL Replica | در این نوشتن استفاده نمی‌شود | حذف شده |
| Redis | `SRem` بعد از حذف؛ شکستش پاسخ را ناموفق نمی‌کند | حاضر و خارج از نتیجه‌گیری |
| Kafka | `UserUnblocked` ناهمگام بعد از حذف واقعی | حاضر و خارج از نتیجه‌گیری |
| user-auth-service | صدور نشست در آماده‌سازی | حذف شده |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §19 و §20 و §23

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف موفق | خود عملیات آن را حذف کرده است | — |
| ردیف ناموفق | می‌ماند. اجرای بعدی شناسهٔ تازه دارد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- جمعیت آماده‌سازی همان شمار شروع‌های open است. کار بدون آیتم آماده ناموفق شمرده می‌شود.
- نبود فیلد `alreadyUnblocked` در پاسخ proto3 به معنی false است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101` و `D-108`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۰ | D-106 و D-108 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6 |
