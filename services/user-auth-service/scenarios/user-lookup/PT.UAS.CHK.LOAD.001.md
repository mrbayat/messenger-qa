# پایداری بررسی وجود کاربر

## 1. Scenario ID

`PT.UAS.CHK.LOAD.001`

## 2. Scenario Name

پایداری بررسی وجود کاربر زیر بار هدف

## 3. Business Objective

آیا فهمیدن وجود یک شماره، برای کاربر واردشده، زیر بار هدف پایدار می‌ماند؟ این خواندن از Replica است و مسیر اوج ورود نیست. کندی آن جریان‌هایی را که قبل از ورود وجود حساب را می‌پرسند معطل می‌کند.

## 4. Description

هر کاربر مجازی access token دارد و وجود یک شمارهٔ از پیش ساخته‌شده را می‌پرسد. واحد کار یک `check-user` است. شمارهٔ هدف کاربر دارد، تا پاسخ مستند `exists: true` باشد. پرسیدن شمارهٔ غایب همان شکل خواندن است و سناریوی جدا نمی‌گیرد.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت موبایل access token را با `Authorization: Bearer <accessToken>` به gateway می‌فرستد. `Q.UAS.001` بسته شده است.
- PostgreSQL Replica پاسخ می‌دهد.
- شماره‌های هدف پیش از پنجره کاربر شده‌اند.
- access tokenها از ورود OTP جدا ساخته شده‌اند و ساختشان داخل پنجره نیست.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: شماره‌های هدف با `otp/send` و `otp/verify` کاربر می‌شوند. جدا از آن، برای هر کاربر مجازی یک access token ساخته می‌شود.
2. اجرای بار: کاربر از gateway، با `Authorization: Bearer <accessToken>`، وجود شمارهٔ هدف خودش را می‌پرسد.
3. مشاهده: پاسخ ۲۰۰ است و `data.exists` برابر `true` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/check-user` | HTTP | `Authorization: Bearer` و شمارهٔ دارای کاربر | HTTP ۲۰۰ و `exists` برابر `true` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.4؛ هدر: Q.UAS.001 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| شمارهٔ هدف | یکی برای هر کاربر مجازی | کاربر موجود | OTP در آماده‌سازی | بله | پیش از پنجره |
| access token | یکی برای هر کاربر مجازی | نشست موبایل | OTP در آماده‌سازی | بله | پیش از پنجره |

شمارهٔ هدف می‌تواند همان حساب صاحب توکن باشد یا حساب دیگری که در آماده‌سازی ساخته شده. سند برای این تفاوت رفتار جدا نگفته و هر دو کلاس «شمارهٔ موجود» هستند.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو کار پیاپی یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — فقط شمارهٔ موجود |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

مسیر access token را در gateway می‌خواهد و در خود سرویس فقط `X-User-ID` را. خواندن از Replica است و نوشتن ندارد. کاربر موجود ۲۰۰ و `exists: true` می‌دهد. خطای دیتابیس هم ۲۰۰ و `exists: false` می‌دهد و وضعیت خطا برنمی‌گرداند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.4؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §6.1

### شرط قبولی این تست

پرسش ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا برای شمارهٔ از پیش ساخته `exists` برابر `true` نباشد. شرط `exists` لازم است چون سند خطای دیتابیس را هم با ۲۰۰ جواب می‌دهد و وضعیت به‌تنهایی آن را نشان نمی‌دهد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد پرسش‌های موفق در ثانیه | steady state |
| Latency | زمان همان `check-user`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | پرسش‌های ناموفق تقسیم بر پرسش‌های انجام‌شده | steady state |
| Saturation | نشست client backend روی PostgreSQL Replica این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 24 | پنجره: steady state | منبع: D-106
- صحت زیر بار: پاسخ ۲۰۰ برای شمارهٔ آماده `exists: true` دارد. آستانهٔ عددی این شرط جدا از Error rate نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و اعتبارسنجی access token | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن کاربر با شماره | داخل اندازه‌گیری |
| PostgreSQL Primary | در این خواندن استفاده نمی‌شود | حذف شده |
| Redis | در این عملیات استفاده نمی‌شود | حذف شده |
| Kafka | در این عملیات استفاده نمی‌شود | حذف شده |
| signal-keys-service | در این عملیات استفاده نمی‌شود | حذف شده |

SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §6.1

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربران آماده‌سازی | از API این فاز حذف نمی‌شوند. اجرای بعدی شمارهٔ تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- ساخت کاربر و توکن داخل Latency پرسش نیست.
- درخواست فقط هدر `Authorization: Bearer <accessToken>` دارد. کوکی وب روی این کلاس نیست.
- Think time خارج از Latency است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
| 2026-11-08 | Q.UAS.001 | هدر `Authorization: Bearer` برای بررسی وجود کاربر نوشته شد |
| 2026-11-08 | D-106 | پیش‌فرض بار فاز ۱ نوشته شد و وضعیت ready شد |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
| 2026-11-08 | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
