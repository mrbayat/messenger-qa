# ارائهٔ همزمان یک refresh

## 1. Scenario ID

`PT.UAS.REF.STRESS.001`

## 2. Scenario Name

فشار ارائهٔ همزمان یک refresh روی یک نشست

## 3. Business Objective

وقتی چند درخواست همزمان همان refresh را بیاورند، آیا یکی می‌چرخد و بقیه بدون نوشتن اضافه همان جانشین را می‌گیرند؟ این قفل روی Primary است. اگر صف قفل طول بکشد یا به‌جای جانشین مشترک خطا بدهد، تکرار شبکه‌ای کلاینت نشست را خراب می‌کند.

## 4. Description

واحد کار یک موج است: چند ارائهٔ همزمان از یک refresh متعلق به یک نشست Mobile. فقط کلاس Mobile است، چون جانشین در بدنه قابل مقایسه است. Web همان قفل را دارد و سناریوی جدا نمی‌گیرد. هر موج یک نشست تازه است. موج بعدی همان توکن سوخته را تکرار نمی‌کند؛ سؤال ارائهٔ کهنهٔ پشت‌سرهم تا آستانهٔ سوءاستفاده این فایل نیست.

## 5. Preconditions

- محیط اجرا `D-102` است.
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- هر موج یک نشست Mobile دارد که refresh آن هنوز چرخانده نشده است.
- سیاست `family` و پنجرهٔ grace در develop برابر ۶۰۴۸۰۰ ثانیه است. موج داخل همین پنجره می‌ماند.
- آستانهٔ سوءاستفاده در develop برابر ۳ است و این سناریو آن مسیر را قدم‌به‌قدم اجرا نمی‌کند.

SOURCE: config.develop.yaml | version: unversioned | auth.refresh_policy و auth.refresh_grace_seconds و auth.refresh_family_abuse_threshold

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: به تعداد موج‌ها نشست Mobile مستقل ساخته می‌شود.
2. اجرای بار: در هر موج، همزمانی تعیین‌شده همان یک `refreshToken` را در بدنه می‌فرستد. کوکی refresh فرستاده نمی‌شود.
3. مشاهده: همهٔ پاسخ‌های موج ۲۰۰ هستند و مقدار `refreshToken` در بدنهٔ آن‌ها یکی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/token/refresh` | HTTP | چند ارائهٔ همزمان یک بدنه | HTTP ۲۰۰ و یکسان بودن `refreshToken` بین پاسخ‌های همان موج | SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §11 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| refresh یک نشست | یکی در هر موج | بین ارائه‌های همان موج مشترک است | OTP در آماده‌سازی | خیر، داخل موج | پیش از هر موج |

تعداد موج و عرض همزمانی هر موج `DECISION_REQUIRED` است.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل رسیدن ارائه‌های یک موج؛ سند فقط همزمانی روی یک `jti` را گفته، نه open یا closed بودن ورود |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد ارائهٔ همزمان در یک موج |
| Arrival rate | DECISION_REQUIRED: اگر موج با نرخ ساخته می‌شود نرخ آن؛ اگر فقط یک موج همزمان است not applicable |
| Ramp-up | DECISION_REQUIRED: شکل همزمان شدن ارائه‌های یک موج |
| Steady state | DECISION_REQUIRED: تعداد موج‌هایی که پنجرهٔ اندازه‌گیری را می‌سازند و فاصله‌شان |
| Ramp-down | not applicable — سؤال این سناریو بعد از خالی شدن قفل، رفتار برگشت بار سرویس نیست |
| Think time | not applicable — داخل یک موج ارائهٔ عمدی فاصله‌دار نیست؛ فاصلهٔ بین موج‌ها خارج از Latency یک ارائه است |
| Data mix | not applicable — فقط Mobile و فقط یک توکن در هر موج |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که موج‌های بعدی را متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

یک `jti` با `FOR UPDATE` روی Primary سریال می‌شود. فقط یک درخواست ردیف تازه می‌نویسد. بقیه‌ای که همان توکن را همزمان آورده‌اند ردیف superseded را می‌بینند و در مسیر grace همان جانشین را می‌گیرند. مسیر grace روی توکن و خانواده نوشتن ندارد. پاسخ موفق Mobile وضعیت ۲۰۰ با جفت توکن است.

SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §11؛ SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.13

### شرط قبولی این تست

ارائه ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا `refreshToken` بدنه با بقیهٔ پاسخ‌های همان موج یکی نباشد. ۴۰۱، از جمله reuse و stale، در این موج ناموفق است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ارائه‌های موفق در ثانیه | steady state |
| Latency | زمان یک ارائه، شامل انتظار پشت قفل، بدون فاصلهٔ بین موج‌ها. p50، p95، p99، و max | steady state |
| Error rate | ارائه‌های ناموفق تقسیم بر ارائه‌های موج‌های اندازه‌گیری | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال صف قفل یا اشباع اتصال | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی ارائهٔ همزمان و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: در هر موج همهٔ پاسخ‌های ۲۰۰ یک `refreshToken` مشترک دارند. آستانهٔ عددی این شرط جدا از Error rate نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| PostgreSQL Primary | قفل `jti` و یک نوشتن برنده | داخل اندازه‌گیری |
| Redis | replay بعد از commit برنده؛ خواندن در مسیر grace | داخل اندازه‌گیری |
| signal-keys-service | در چرخش صدا زده نمی‌شود | حذف شده |
| Kafka | در این مسیر رویداد دامنه در سند نیست | حذف شده |

SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §11

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| نشست و ردیف superseded هر موج | از API این فاز حذف نمی‌شود. موج بعدی نشست تازه است | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- عرض موج تا تصمیم بار عدد ندارد. پلهٔ ظرفیت ساخته نشده، چون سؤال این فاز پیدا کردن سقف سرویس نیست؛ سؤال، رفتار سندشدهٔ قفل یک `jti` است.
- مقایسهٔ توکن فقط بین پاسخ‌های همان موج است.
- Think time داخل موج موضوع تست نیست.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
