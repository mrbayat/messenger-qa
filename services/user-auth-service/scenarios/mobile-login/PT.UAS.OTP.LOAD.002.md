# ارسال تکراری OTP برای یک شماره

## 1. Scenario ID

`PT.UAS.OTP.LOAD.002`

## 2. Scenario Name

پایداری ارسال تکراری OTP برای یک شماره

## 3. Business Objective

آیا تکرار `otp/send` برای شماره‌ای که OTP فعال دارد، زیر همزمانی، به‌جای صدور کد تازه همان OTP را نگه می‌دارد؟ اگر این مانع از کار بیفتد، تکرار کلاینت نوشتن Redis و انتشار SMS را تکثیر می‌کند.

## 4. Description

بازیگر چند کلاینت است که از gateway، همزمان برای یک شمارهٔ مشترک `otp/send` می‌زنند. واحد کار یک ارسال تکراری است، نه ورود کامل. OTP آن شماره پیش از پنجرهٔ اندازه‌گیری ساخته شده و تا پایان پنجره زنده است. verify در این سناریو اجرا نمی‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس از gateway به `otp/send` می‌رسد و این مسیر access token نمی‌خواهد.
- Redis پاسخ می‌دهد.
- یک شمارهٔ مصنوعی، پیش از پنجره، یک OTP فعال دارد و زمان باقی‌مانده‌اش از طول پنجره بیشتر است.
- این شماره با سناریوی `PT.UAS.OTP.LOAD.001` مشترک نیست.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: یک‌بار `otp/send` برای شمارهٔ مشترک زده می‌شود و پاسخ ۲۰۰ گرفته می‌شود.
2. اجرای بار: کاربرهای مجازی فقط همان شماره را دوباره `otp/send` می‌کنند، داخل TTL.
3. مشاهده: هر پاسخ اندازه‌گیری ۲۰۰ است و `data.remainSecond` را دارد.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `POST /api/auth/v1/otp/send` | HTTP | شماره با OTP فعال | HTTP ۲۰۰ و بودن `remainSecond` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.2 |

گام آماده‌سازی در گذردهی و Latency شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| شمارهٔ موبایل | یک شماره برای کل اجرا | همهٔ کاربرها همان شماره | مصنوعی با الگوی `+989` و ۹ رقم | خیر | داخل آماده‌سازی |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای ارسال تکراری |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد کاربر مجازی روی همان شماره |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ اگر closed باشد و pacing جدا از Think time لازم نباشد not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجره، کوتاه‌تر از TTL باقی‌ماندهٔ OTP آماده |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ بین ارسال‌های یک کاربر مجازی |
| Data mix | not applicable — یک شماره و یک کلاس درخواست |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

اگر OTP همان شماره فعال باشد، ارسال ۲۰۰ برمی‌گرداند، `remainSecond` می‌دهد، کد تازه نمی‌سازد، و SMS تازه منتشر نمی‌کند. اگر خواندن TTL صفر یا کمتر شود، `remainSecond` در پاسخ نمی‌آید. TTL در develop برابر ۱۲۰ ثانیه است.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2؛ SOURCE: config.develop.yaml | version: unversioned | auth.otp_expire_seconds

### شرط قبولی این تست

ارسال ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا بدنه `remainSecond` نداشته باشد. انتشار نشدن Kafka شرط جداگانه‌ای نیست، چون این فاز فقط HTTP را می‌بیند و نبود `remainSecond` همان نشانهٔ قابل‌مشاهدهٔ صدورنشدن کد تازه است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ارسال‌های تکراری موفق در ثانیه | steady state |
| Latency | زمان همان `otp/send`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | ارسال‌های ناموفق تقسیم بر ارسال‌های اندازه‌گیری‌شده | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی ارسال تکراری و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: هر پاسخ موفق ۲۰۰ است و `remainSecond` دارد. آستانهٔ عددی این شرط جدا از Error rate نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| Redis | خواندن OTP فعال و TTL | داخل اندازه‌گیری |
| PostgreSQL | در این شاخه نوشته نمی‌شود | حذف شده — ارسال تکراری کاربر نمی‌سازد |
| Kafka | در این شاخه رویداد تازه منتشر نمی‌شود | حذف شده — سند می‌گوید ارسال تکراری SMS جدید منتشر نمی‌کند |
| signal-keys-service | در این عملیات نیست | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کلید OTP | با TTL خودش از Redis می‌رود. اجرای بعدی شمارهٔ دیگری برمی‌دارد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- شماره بین همهٔ کاربرهای مجازی این سناریو مشترک است. این اشتراک موضوع تست است.
- پنجره باید پیش از پایان OTP آماده تمام شود، وگرنه درخواست بعدی کلاس «ارسال اول» می‌شود و نشانهٔ موفقیت این سناریو را خراب می‌کند.
- Think time خارج از Latency است.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
