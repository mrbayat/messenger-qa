# نظرسنجی وضعیت QR

## 1. Scenario ID

`PT.UAS.QR.LOAD.002`

## 2. Scenario Name

پایداری نظرسنجی وضعیت QR زیر بار هدف

## 3. Business Objective

آیا خواندن وضعیت یک توکن جفت‌شدن زیر بار هدف پایدار می‌ماند؟ کلاینت وب تا پیش از تأیید این مسیر را تکرار می‌کند. اگر این خواندن کند شود، ورود وب حتی وقتی approve سالم است معطل می‌ماند.

## 4. Description

بازیگر کلاینت وب است. واحد کار یک `GET /qr/status` است. توکن‌ها پیش از پنجره ساخته شده‌اند و در طول پنجره approve یا complete نمی‌شوند، تا کلاس درخواست روی `pending` بماند. این سناریو سؤال تکمیل ورود را دوباره نمی‌پرسد.

## 5. Preconditions

- محیط اجرا `D-102` است.
- مسیر status از gateway در دسترس است و access token نمی‌خواهد.
- Redis پاسخ می‌دهد.
- توکن‌های `pending` پیش از پنجره ساخته شده‌اند و TTL باقی‌مانده از طول پنجره بیشتر است.
- توکن‌ها با `PT.UAS.QR.LOAD.001` مشترک نیستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک‌بار `qr/request` زده می‌شود و `pairingToken` نگه داشته می‌شود.
2. اجرای بار: هر کاربر مجازی وضعیت همان توکن را می‌خواند.
3. مشاهده: پاسخ ۲۰۰ است و `data.status` برابر `pending` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت وب از gateway | `GET /api/auth/v1/qr/status` | HTTP | توکن `pending` زنده | HTTP ۲۰۰ و `status` برابر `pending` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.9 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| `pairingToken` | یکی برای هر کاربر مجازی | سرویس در آماده‌سازی می‌سازد | پاسخ `qr/request` | بله | پیش از پنجره |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای نظرسنجی |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد کاربر مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ اگر closed باشد و pacing جدا از Think time لازم نباشد not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجره، کوتاه‌تر از TTL باقی‌ماندهٔ توکن |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو نظرسنجی یک کاربر |
| Data mix | not applicable — فقط وضعیت `pending` |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

خواندن وضعیت نوشتن ندارد. توکن موجود ۲۰۰ و یکی از `pending`، `approved`، یا `expired` برمی‌گرداند. توکن گم‌شده هم ۲۰۰ و `expired` است. اعتبارسنجی query وضعیت ۴۰۰ می‌دهد. TTL در develop برابر ۲۰۰ ثانیه است.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.9؛ SOURCE: config.develop.yaml | version: unversioned | auth.qr_expire_seconds

### شرط قبولی این تست

نظرسنجی ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا `status` چیزی جز `pending` باشد. `expired` در این سناریو ناموفق است، چون دادهٔ آماده باید زنده بماند و این پاسخ نشان می‌دهد کلاس درخواست عوض شده است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد نظرسنجی‌های موفق در ثانیه | steady state |
| Latency | زمان همان GET، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | نظرسنجی‌های ناموفق تقسیم بر نظرسنجی‌های انجام‌شده | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی نظرسنجی و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: پاسخ موفق ۲۰۰ است و `status` برابر `pending` می‌ماند. آستانهٔ عددی جدا از Error rate نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| Redis | خواندن حالت QR | داخل اندازه‌گیری |
| PostgreSQL | در این خواندن استفاده نمی‌شود | حذف شده |
| signal-keys-service | در این خواندن استفاده نمی‌شود | حذف شده |
| Kafka | در این خواندن استفاده نمی‌شود | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.9

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| توکن QR | با TTL از Redis حذف می‌شود | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- در پنجره هیچ approve یا complete روی این توکن‌ها زده نمی‌شود.
- Think time خارج از Latency است.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
