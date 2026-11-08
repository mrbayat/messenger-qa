# پایداری تغییر ایمیل

## 1. Scenario ID

`PT.UAS.EMAIL.LOAD.001`

## 2. Scenario Name

پایداری تغییر ایمیل زیر بار هدف

## 3. Business Objective

آیا کاربر واردشده زیر بار هدف ایمیل یکتای خودش را ثبت می‌کند؟ این مسیر اوج ورود نیست، ولی نوشتن Primary و ایندکس یکتای ایمیل است. کندی یا خطای آن ثبت ایمیل را برای کاربر خراب می‌کند.

## 4. Description

هر کاربر مجازی از قبل حساب و access token موبایل دارد. واحد کار یک `email/change` با نشانی تازه و یکتا است. تکرار همان نشانی مسیر بدون نوشتن است و کلاس این سناریو نیست. دو کاربر یک نشانی را همزمان نمی‌فرستند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت موبایل access token را با `Authorization: Bearer <accessToken>` به gateway می‌فرستد. `Q.UAS.001` بسته شده است.
- PostgreSQL Primary پاسخ می‌دهد.
- کاربرها پیش از پنجره با OTP ساخته شده‌اند و ایمیل اولیه ندارند.
- نشانی‌ها مصنوعی‌اند و در `users` نیستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: هر کاربر مجازی یک‌بار `otp/send` و `otp/verify` می‌شود و access token نگه داشته می‌شود.
2. اجرای بار: کاربر از gateway، با `Authorization: Bearer <accessToken>`، یک ایمیل یکتا می‌فرستد.
3. مشاهده: پاسخ ۲۰۰ است و `data.email` برابر شکل نرمال‌شدهٔ همان نشانی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/email/change` | HTTP | `Authorization: Bearer` و ایمیل تازه و یکتا | HTTP ۲۰۰ و برابر بودن `email` با مقدار نرمال‌شده | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.6؛ هدر: Q.UAS.001 |

ورود OTP در گذردهی این سناریو شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر و access token | یکی برای هر کاربر مجازی | حساب بدون ایمیل | OTP در آماده‌سازی | بله | پیش از پنجره |
| ایمیل | یکی در هر درخواست | یکتا در کل اجرا | مصنوعی، مطابق قاعدهٔ `auth_email` | بله | داخل تست |

اگر مدل بار بیش از یک بار برای هر کاربر حلقه بزند، هر بار نشانی تازه‌ای لازم است. تعداد تکرار `DECISION_REQUIRED` است.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای تغییر ایمیل |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد کاربر مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ اگر closed باشد و pacing جدا از Think time لازم نباشد not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو تغییر یک کاربر، اگر مدل بیش از یک تغییر داشته باشد |
| Data mix | not applicable — فقط ایمیل تازه و یکتا |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

سرویس نشانی را trim و lowercase می‌کند، روی Primary در `users.email` می‌نویسد، و ۲۰۰ با همان مقدار نرمال‌شده برمی‌گرداند. ایمیل مال کاربر دیگر ۴۰۹ است. کاربر نبودن ۴۰۴ است. خطای پیش‌بینی‌نشدهٔ مخزن ۵۰۰ است. این مسیر رویداد Kafka منتشر نمی‌کند و توکن را نمی‌چرخاند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.6

### شرط قبولی این تست

تغییر ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا `email` پاسخ با شکل نرمال‌شدهٔ ورودی یکی نباشد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تغییرهای موفق در ثانیه | steady state |
| Latency | زمان همان `email/change`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | تغییرهای ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی تغییر ایمیل و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: `email` پاسخ ۲۰۰ برابر مقدار نرمال‌شدهٔ ارسالی است. آستانهٔ عددی این شرط جدا از Error rate نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و اعتبارسنجی access token | داخل اندازه‌گیری |
| PostgreSQL Primary | به‌روزرسانی ایمیل | داخل اندازه‌گیری |
| Redis | در این عملیات استفاده نمی‌شود | حذف شده |
| Kafka | سند برای این مسیر رویداد نمی‌گوید | حذف شده |
| signal-keys-service | در این عملیات استفاده نمی‌شود | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.6

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ایمیل نوشته‌شده و کاربر | از API این فاز حذف نمی‌شود. اجرای بعدی کاربر و نشانی تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. نشانی تکراری در اجرای بعدی ۴۰۹ می‌سازد |

## 15. Implementation Notes

- دو کاربر یک نشانی نمی‌فرستند. رقابت روی یک ایمیل سؤال این سناریو نیست.
- درخواست فقط هدر `Authorization: Bearer <accessToken>` دارد. کوکی وب روی این کلاس نیست.
- Think time خارج از Latency است.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
| 2026-11-08 | Q.UAS.001 | هدر `Authorization: Bearer` برای تغییر ایمیل نوشته شد |
