# پایداری برچسب دستگاه موبایل

## 1. Scenario ID

`PT.SKS.LBL.LOAD.001`

## 2. Scenario Name

پایداری برچسب نمایشی دستگاه موبایل زیر بار هدف

## 3. Business Objective

آیا کاربر موبایل زیر بار هدف برچسب دستگاه ثبت‌شدهٔ خودش را می‌نویسد؟ این مسیر اوج شروع نشست نیست، ولی Primary و هش Redis را با هم به‌روز می‌کند. نقش وب این کار را نمی‌کند.

## 4. Description

واحد کار یک `PUT /devices/display-name` است. صدازننده نقش `user.mobile` دارد و توکن را با Bearer می‌فرستد. `deviceId` بدنه دستگاهی از همان کاربر است که قبلاً ثبت شده. برچسب حداکثر ۴۰ نویسهٔ یونیکد است و خالی نیست. پاک کردن برچسب کلاس این سناریو نیست.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت موبایل `Authorization: Bearer <accessToken>` می‌فرستد. gateway نقش `user.mobile` و بقیهٔ هدرهای هویتی را می‌سازد.
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- برای `(X-User-ID, deviceId)` ردیف `user_device` هست.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: کاربر موبایل وارد می‌شود و دستگاهش ثبت می‌شود.
2. اجرای بار: همان کاربر یک برچسب تازه برای `deviceId` دستگاه خودش می‌فرستد.
3. مشاهده: پاسخ ۲۰۰ است و بدنهٔ بدون پوشش، `deviceId` و `displayName` همان درخواست را دارد.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `PUT /api/signal/v1/devices/display-name` | HTTP | نقش `user.mobile` و دستگاه ثبت‌شدهٔ خودش | HTTP ۲۰۰ و برابر بودن `deviceId` و `displayName` | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §14 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| دستگاه موبایل | یکی برای هر کاربر مجازی | ثبت‌شده زیر همان کاربر | آماده‌سازی | بله | پیش از پنجره |
| `displayName` | یکی در هر درخواست | ۱ تا ۴۰ نویسهٔ یونیکد، غیرخالی | مصنوعی | بله | داخل تست |

اگر مدل بیش از یک بار برای هر دستگاه حلقه بزند، هر بار برچسب تازه‌ای فرستاده می‌شود. تعداد تکرار `DECISION_REQUIRED` است.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای برچسب |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد کاربر مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ وگرنه not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو برچسب یک دستگاه، اگر مدل حلقه داشته باشد |
| Data mix | not applicable — فقط موبایل و برچسب غیرخالی |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

نقش غیر از `user.mobile` پیش از خواندن بدنه ۴۰۳ می‌گیرد. برچسب معتبر ۲۰۰ با شیء بدون پوشش برمی‌گرداند. سرویس در یک تراکنش Primary برچسب را می‌نویسد و فهرست دستگاه را می‌خواند، سپس هش Redis را بازنویسی می‌کند. Kafka ندارد. نبود ردیف دستگاه ۴۰۴ است. نام بلندتر از ۴۰ نویسه ۴۰۰ است.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §13.10؛ SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §14

### شرط قبولی این تست

برچسب ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، `deviceId` یا `displayName` پاسخ با درخواست یکی نباشد، timeout شود، یا اتصال قطع شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد برچسب‌های موفق در ثانیه | steady state |
| Latency | زمان همان PUT، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | برچسب‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی برچسب و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — نابرابری فیلدها خودش پاسخ را ناموفق می‌کند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| signal-keys-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و نقش `user.mobile` | داخل اندازه‌گیری |
| PostgreSQL Primary | به‌روزرسانی برچسب و فهرست دستگاه | داخل اندازه‌گیری |
| Redis | بازنویسی هش بعد از تراکنش | داخل اندازه‌گیری |
| Kafka | در این مسیر نیست | حذف شده |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| برچسب ذخیره‌شده | REST جدا برای پاک کردن در این سناریو صدا زده نمی‌شود. اجرای بعدی دستگاه تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- نقش `user.web` و پاسخ ۴۰۳ کلاس عملکردی این فاز نیست.
- اسکریپت هنوز ساخته نشده است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۰۸ | — | ثبت اولیه. وضعیت `blocked` تا ورود عدد بار |
