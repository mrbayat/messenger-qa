# پایداری گزارش کاربر

## 1. Scenario ID

`PT.UBS.RPT.LOAD.001`

## 2. Scenario Name

پایداری ثبت گزارش تازه زیر نرخ هدف

## 3. Business Objective

آیا ثبت گزارش یک کاربر دیگر زیر نرخ هدف پایدار می‌ماند؟ این مسیر اوج مسدودسازی نیست، ولی تنها نوشتن گزارش است. کندی یا خطای آن ثبت تخلف را برای کاربر ناموفق نشان می‌دهد.

## 4. Description

هر کار یک `ReportUser` با `reportedUserId` تازه است. گزارش تکراری همان جفت هم OK است، ولی کلاس این سناریو نیست. شناسهٔ گزارش‌شده شناسهٔ خود گزارش‌دهنده نیست. پاسخ موفق خالی است و ردیف از روی پاسخ دیده نمی‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس gRPC از gateway است. metadata `authorization: Bearer <accessToken>` است و `x-user-id` فرستاده نمی‌شود. `D-108` و `D-104`
- PostgreSQL Primary پاسخ می‌دهد.
- جفت هر کار پیش از همان فراخوانی در `user_report` نیست.
- نشست‌ها پیش از پنجره ساخته شده‌اند.
- این شناسه‌ها در سناریوی دیگر گزارش نمی‌شوند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کار یک نشست موبایل ساخته می‌شود. `ReportUser` در این گام زده نمی‌شود.
2. اجرای بار: هر ورود کار یک گزارش با شناسهٔ تازه است. کار تکرار نمی‌شود.
3. مشاهده: وضعیت gRPC برابر OK است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `UserReportService.ReportUser` | gRPC | جفت تازه؛ metadata `authorization: Bearer` | وضعیت OK و پاسخ خالی | SOURCE: blocked.proto \| version: unversioned \| ReportUser؛ SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §14؛ هویت: D-108 |

ورود OTP در گذردهی شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست موبایل | ۲۱۰ | یک Bearer برای هر گزارش | OTP در آماده‌سازی | بله | پیش از پنجره |
| `reportedUserId` | یکی برای هر کار | حداکثر ۱۰۰ بایت، بدون نویسهٔ کنترلی، نابرابر با گزارش‌دهنده | مصنوعی | بله | داخل تست |

شمار شروع‌شده ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. منبع: D-106

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §14

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر گزارش یک کار یک‌باره است و تکرارش مسیر برخورد یکتایی است. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | not applicable — هر جفت یک گزارش دارد |
| Data mix | not applicable — فقط گزارش تازه |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

گزارش خود `INVALID_ARGUMENT` است. درج روی Primary است. نقض یکتای `(reporter_user_id, reported_user_id)` با کد `23505` به موفقیت API تبدیل می‌شود. این سناریو جفت تکراری نمی‌فرستد. برای گزارش رویداد Kafka در سند نیست. Redis در این مسیر نیست.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §12 و §14 و §18 و §20

### شرط قبولی این تست

فراخوانی ناموفق است اگر وضعیت غیر از OK باشد، timeout شود، یا اتصال قطع شود. ماندن ردیف از روی پاسخ خالی دیده نمی‌شود و شرط جدا ندارد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد گزارش‌های موفق در ثانیه | steady state |
| Latency | زمان همان `ReportUser`، بدون ساخت نشست. p50، p95، p99، و max | steady state |
| Error rate | گزارش‌های ناموفق تقسیم بر گزارش‌های انجام‌شده | steady state |
| Saturation | آستانهٔ عددی ندارد. سقف pool در سند معماری این سرویس نیامده است. منبع: D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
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
| PostgreSQL Primary | درج `user_report` | داخل اندازه‌گیری |
| PostgreSQL Replica | در این نوشتن استفاده نمی‌شود | حذف شده |
| Redis | در این عملیات استفاده نمی‌شود | حذف شده |
| Kafka | برای گزارش رویدادی در سند نیست | حذف شده |
| user-auth-service | صدور نشست در آماده‌سازی | حذف شده |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §18 و §20 و §32.3

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_report` | گزارش فقط ساخته می‌شود و API حذف ندارد. اجرای بعدی شناسهٔ تازه دارد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- شناسهٔ هدف مصنوعی است. سرویس شناسه را به‌شرط طول و نبود نویسهٔ کنترلی می‌پذیرد و موجودیت کاربر جدا ندارد.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101` و `D-108`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۰ | D-106 و D-108 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6 |
