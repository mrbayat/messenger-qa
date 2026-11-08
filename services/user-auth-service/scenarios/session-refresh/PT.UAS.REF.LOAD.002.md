# پایداری تکرار refresh داخل پنجرهٔ grace

## 1. Scenario ID

`PT.UAS.REF.LOAD.002`

## 2. Scenario Name

پایداری تکرار refresh داخل پنجرهٔ grace

## 3. Business Objective

آیا کلاینتی که پاسخ چرخش را گم کرده و همان refresh قبلی را دوباره می‌فرستد، زیر بار هدف همان جانشین را با وضعیت ۲۰۰ می‌گیرد؟ سند این تکرار را مسیر رایج از دست رفتن پاسخ شبکه می‌داند. اگر کند یا به‌جای جانشین مشترک خطا بدهد، کاربر بی‌دلیل از نشست بیرون می‌افتد.

## 4. Description

هر کاربر مجازی یک نشست Mobile دارد که پیش از پنجره یک‌بار چرخیده است. واحد کار یک ارائهٔ دوبارهٔ همان refresh قدیمی است، نه چرخش تازه. در طول پنجره توکن ارسالی عوض نمی‌شود. مسیر grace نوشتن روی توکن و خانواده ندارد. چرخش زنجیره‌ای سؤال `PT.UAS.REF.LOAD.001` است و موج همزمان روی توکن هنوز زنده سؤال `PT.UAS.REF.STRESS.001` است. کلاس Web همان خواندن را دارد و سناریوی جدا نمی‌گیرد، چون جانشین Mobile در بدنه قابل مقایسه است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- `token/refresh` از gateway در دسترس است و access token نمی‌خواهد.
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- برای هر کاربر، یک نشست Mobile خارج از پنجره ساخته شده و یک‌بار با موفقیت چرخیده است. refresh ارسالی در پنجره همان توکن ارائه‌شده به آن چرخش است، نه جانشین.
- چرخش آماده‌سازی تازه است و داخل پنجرهٔ grace می‌ماند. در develop این پنجره ۶۰۴۸۰۰ ثانیه است.
- سیاست `family` روشن است. این سناریو توکن کهنهٔ بیرون از grace و آستانهٔ سوءاستفاده را هدف نمی‌گیرد.
- توکن‌ها با سناریوهای دیگر refresh مشترک نیستند.

SOURCE: config.develop.yaml | version: unversioned | auth.refresh_grace_seconds و auth.refresh_policy

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: هر کاربر یک نشست Mobile می‌گیرد، همان refresh اولیه را یک‌بار می‌فرستد، پاسخ ۲۰۰ را نگه می‌دارد، و برای پنجره همان refresh اولیه را کنار می‌گذارد. جانشین فقط برای مقایسه ذخیره می‌شود.
2. اجرای بار: کاربر در هر تلاش همان refresh اولیه را در بدنه می‌فرستد. کوکی refresh و هدر Bearer فرستاده نمی‌شود. توکن ارسالی بعد از ۲۰۰ عوض نمی‌شود.
3. مشاهده: پاسخ ۲۰۰ است، `accessToken` در بدنه هست، و `refreshToken` بدنه با جانشین ذخیره‌شده در آماده‌سازی یکی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/token/refresh` | HTTP | بدنهٔ refresh قبلاً چرخیده‌شده، داخل grace | HTTP ۲۰۰، بودن `accessToken`، و یکسان بودن `refreshToken` با جانشین آماده‌سازی | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.13؛ SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §11 |

چرخش آماده‌سازی در گذردهی و Latency شمرده نمی‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| refresh اولیه | یکی برای هر کاربر | توکن superseded داخل grace | OTP و یک چرخش در آماده‌سازی | بله | پیش از پنجره |
| جانشین مورد انتظار | یکی برای هر کاربر | refresh پاسخ همان چرخش | پاسخ آماده‌سازی | بله | پیش از پنجره، فقط برای مقایسه |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای تکرار داخل grace |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد نشست مستقل |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ اگر closed باشد و pacing جدا از Think time لازم نباشد not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجره. این مدت باید داخل grace بماند |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو تکرار یک توکن قدیمی |
| Data mix | not applicable — فقط Mobile و فقط مسیر grace |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

اگر توکن قبلاً چرخیده و هنوز داخل grace باشد، سرویس همان refresh جانشین را دوباره می‌دهد و access تازه می‌سازد. این مسیر روی توکن و خانواده نوشتن ندارد. Redis مسیر سریع است و اگر نباشد جانشین مهرشده در PostgreSQL جواب می‌دهد. تکرار دیرهنگام شبکه در سند حالت رایج این مسیر است، نه سرقت. بیرون از grace پاسخ `REFRESH_TOKEN_STALE` با `terminal: false` و وضعیت ۴۰۱ است. این سناریو آن شاخه را اجرا نمی‌کند.

SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §4، §10 و §11؛ SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.13

### شرط قبولی این تست

تکرار ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، `accessToken` نباشد، یا `refreshToken` با جانشین آماده‌سازی یکی نباشد. ۴۰۱، از جمله stale و reuse، ناموفق است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تکرارهای موفق داخل grace در ثانیه | steady state |
| Latency | زمان همان درخواست، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | تکرارهای ناموفق تقسیم بر تکرارهای تلاش‌شده | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی تکرار داخل grace و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: `refreshToken` هر پاسخ ۲۰۰ با جانشین آماده‌سازی همان کاربر یکی است. آستانهٔ عددی این شرط جدا از Error rate نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| Redis | خواندن replay؛ در سند مسیر سریع و بدون حذف کلید است | داخل اندازه‌گیری |
| PostgreSQL Primary | جانشین مهرشده وقتی Redis جواب ندهد. این مسیر نوشتن ندارد | داخل اندازه‌گیری |
| Kafka | در این مسیر رویداد دامنه در سند نیست | حذف شده |
| signal-keys-service | در چرخش و grace صدا زده نمی‌شود | حذف شده |

SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §5 و §11

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| نشست و ردیف superseded | job در این فاز اجرا نمی‌شود و از API این سناریو حذف نمی‌شود. اجرای بعدی نشست تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- بعد از آماده‌سازی، جانشین را به‌جای توکن قدیمی نفرستید. آن کار سناریوی چرخش است.
- ارائهٔ همزمان همان توکن را در این فایل نسازید. آن کار سناریوی STRESS است.
- Think time خارج از Latency است.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه، پس از بازبینی پوشش Business |
