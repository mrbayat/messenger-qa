# چرخش طولانی و انباشت نشست

## 1. Scenario ID

`PT.UAS.REF.SOAK.001`

## 2. Scenario Name

اثر چرخش طولانی بر پایداری نشست

## 3. Business Objective

آیا چرخش پیوسته، در مدتی که ردیف superseded و کلید replay جمع می‌شوند، همچنان پاسخ ۲۰۰ با تأخیر پایدار می‌دهد؟ job پاکسازی در این فاز اجرا نمی‌شود. اگر انباشت نشست را خراب کند، کاربر در استفادهٔ طولانی مجبور به ورود دوباره می‌شود.

## 4. Description

جمعیت ثابتی از نشست‌های Mobile، هر کدام زنجیرهٔ خودش را پشت سر هم می‌چرخاند. واحد کار یک چرخش موفق است. توکن ارسالی همیشه جانشین آخرین ۲۰۰ همان کاربر است، تا مسیر rotation بماند و مسیر grace اندازه‌گیری نشود. Web در این فایل نیست تا سؤال انباشت با تفاوت کوکی و بدنه قاطی نشود؛ کار سرور هر دو کلاس همان چرخش است و پایداری کلاس‌ها در `PT.UAS.REF.LOAD.001` است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- مصرف‌کنندهٔ job پاکسازی در این اجرا feed نمی‌شود و سناریوی job نوشته نشده است.
- نشست‌های Mobile پیش از پنجره از OTP ساخته شده‌اند و به سناریوی LOAD یا STRESS همین قابلیت وصل نیستند.
- پنجرهٔ grace و TTL replay در develop برابر ۶۰۴۸۰۰ ثانیه است. این عدد مدت تست نیست.

SOURCE: config.develop.yaml | version: unversioned | auth.refresh_grace_seconds و auth.refresh_replay_cache_ttl_seconds

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: هر کاربر مجازی یک نشست Mobile مستقل می‌گیرد.
2. اجرای بار: در طول پنجرهٔ طولانی، هر کاربر refresh جاری را می‌فرستد و پس از ۲۰۰ جانشین را برای نوبت بعد نگه می‌دارد.
3. مشاهده: پاسخ ۲۰۰ است و بدنه هر دو توکن را دارد. تأخیر و خطا در همان پنجرهٔ طولانی گزارش می‌شوند.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/token/refresh` | HTTP | بدنهٔ refresh جاری همان زنجیره | HTTP ۲۰۰ و بودن هر دو توکن در `data` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.13 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست Mobile | یکی برای هر کاربر مجازی | زنجیرهٔ مستقل | OTP در آماده‌سازی | بله | پیش از پنجره، جانشین داخل تست |

تعداد چرخش هر زنجیره تابع مدت پنجره و Think time است و هر دو `DECISION_REQUIRED` هستند.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای چرخش طولانی |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد زنجیرهٔ مستقل |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ اگر closed باشد و pacing جدا از Think time لازم نباشد not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار پایه |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ طولانی که سؤال انباشت روی آن سنجیده می‌شود |
| Ramp-down | not applicable — سؤال این سناریو افت بعد از قطع بار نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو چرخش یک زنجیره |
| Data mix | not applicable — فقط Mobile و فقط مسیر rotation |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرای طولانی را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

هر چرخش ردیف قبلی را حذف فیزیکی نمی‌کند؛ آن را superseded می‌کند و ردیف تازه می‌سازد. کلید replay تا TTL می‌ماند. پاکسازی این ردیف‌ها با job است و در این اجرا انجام نمی‌شود. پاسخ موفق Mobile همان ۲۰۰ با جفت توکن است.

SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §11؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §9.4

### شرط قبولی این تست

چرخش ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا بدنه جفت توکن را نداشته باشد. شمارش ردیف دیتابیس و حجم Redis شرط قبولی نیستند، چون این فاز فقط HTTP را می‌بیند. سند انباشت را علت سؤال این تست می‌کند، نه یک آستانهٔ جدا.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد چرخش‌های موفق در ثانیه | steady state |
| Latency | زمان همان درخواست، بدون Think time. p50، p95، p99، و max در پنجرهٔ طولانی | steady state |
| Error rate | چرخش‌های ناموفق تقسیم بر چرخش‌های تلاش‌شده | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع، از جمله اگر قرار است رشد ذخیره دیده شود | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی در پنجرهٔ طولانی و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — اثر قابل‌سنجش این فاز همان نشانهٔ موفقیت HTTP است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| PostgreSQL Primary | انباشت ردیف superseded و نوشتن ردیف تازه | داخل اندازه‌گیری |
| Redis | انباشت کلید replay | داخل اندازه‌گیری — حجم کلید شرط قبولی HTTP نیست |
| messenger-job-service | پاکسازی را در این اجرا شروع نمی‌کند | حذف شده |
| signal-keys-service | در چرخش صدا زده نمی‌شود | حذف شده |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف‌های چرخیده‌شده و کلید replay | در این فاز job اجرا نمی‌شود و از API ورود حذف نمی‌شوند | گزارش شود؛ نتیجهٔ همین اجرا را باطل نمی‌کند. اجرای بعدی باید زنجیرهٔ تازه بسازد تا اندازه‌گیری‌ها روی ماندهٔ این تست نشیند |

## 15. Implementation Notes

- کاربر بعد از ۲۰۰ توکن قبلی را دوباره نمی‌فرستد.
- مدت پنجره عدد محصول نیست و تا تصمیم بار خالی می‌ماند.
- Think time خارج از Latency است.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
