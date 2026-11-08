# پایداری ورود اول موبایل

## 1. Scenario ID

`PT.UAS.OTP.LOAD.001`

## 2. Scenario Name

پایداری ورود اول موبایل زیر بار هدف

## 3. Business Objective

آیا کاربر تازه‌ای که شمارهٔ بدون حساب دارد، زیر بار هدف از gateway وارد می‌شود و نشست موبایل می‌گیرد؟ اگر این مسیر کند یا ناموفق شود، ورود اول به محصول خراب می‌شود.

## 4. Description

بازیگر کلاینت موبایل است و از gateway به user-auth-service می‌رسد. واحد کار یک ورود کامل است: `otp/send` و سپس `otp/verify` برای همان شماره. در طول اجرا هر کاربر مجازی یک شمارهٔ ثابت و تازه دارد. شماره در شروع اجرا کاربر ندارد، تا شاخهٔ ورود مجدد و صدازدن signal-keys اجرا نشود. کد OTP همان مقدار ثابتی است که خارج از مخزن به تیم QA داده شده و در این فایل نوشته نمی‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است. نام محیط تا پذیرش آن تصمیم این‌جا نوشته نمی‌شود.
- تماس از gateway به مسیرهای همین سرویس می‌رسد. این دو مسیر در سند سرویس access token نمی‌خواهند.
- Redis و PostgreSQL پاسخ می‌دهند. Kafka می‌تواند حاضر باشد؛ تحویل رویداد شرط این سناریو نیست.
- هر شمارهٔ این اجرا در `users` نیست و OTP فعال قبلی ندارد.
- مقدار `otpCode` خارج از مخزن در اختیار اجراست.
- این اجرا شماره و نشست سناریوی دیگر را مصرف نمی‌کند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجرهٔ اندازه‌گیری: شماره‌های مصنوعی یکتا ساخته می‌شوند. درخواستی به سرویس زده نمی‌شود.
2. اجرای بار: هر کاربر مجازی برای شمارهٔ خودش `otp/send` می‌زند. بعد از Think time، و پیش از پایان TTL همان OTP، `otp/verify` را با همان شماره و کد ثابت می‌زند.
3. مشاهدهٔ نشانهٔ موفقیت: هر دو پاسخ وضعیت ۲۰۰ دارند. بدنهٔ verify فیلدهای `accessToken` و `refreshToken` را دارد.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/otp/send` | HTTP | شمارهٔ بدون OTP فعال | HTTP ۲۰۰ | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.2 |
| 2 | کلاینت موبایل از gateway | `POST /api/auth/v1/otp/verify` | HTTP | همان شماره و کد ثابت | HTTP ۲۰۰ و بودن `accessToken` و `refreshToken` در `data` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.3 |

نشانهٔ موفقیت واحد کار، ۲۰۰ بودن هر دو گام است. گذردهی روی ورود کامل حساب می‌شود، نه روی تک‌درخواست.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| شمارهٔ موبایل | برابر تعداد کاربر مجازی | یک شماره برای هر کاربر، بدون ردیف `users` | مصنوعی با الگوی `+989` و ۹ رقم | بله | داخل تست، پیش از پنجره |
| `otpCode` | یک مقدار برای کل اجرا | یک کد ثابت | خارج از مخزن، تحویل تیم QA | خیر | خارج از مخزن |

حجم کاربر مجازی `DECISION_REQUIRED` است و در پروفایل بار می‌ماند.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای ورود کامل |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد کاربر مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ اگر closed باشد و pacing جدا از Think time لازم نباشد not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ send تا verify، خارج از Latency، و کوتاه‌تر از TTL سند |
| Data mix | not applicable — یک کلاس ورود اول |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

TTL سند در develop برابر ۱۲۰ ثانیه است. SOURCE: config.develop.yaml | version: unversioned | auth.otp_expire_seconds. این مقدار آستانهٔ قبولی تأخیر نیست.

## 10. Expected Behavior

### رفتار مستند محصول

ارسال اول برای شمارهٔ بدون OTP فعال ۲۰۰ و `data` خالی برمی‌گرداند و کد را در Redis می‌نویسد. تأیید همان کد برای شمارهٔ بدون کاربر، کاربر را می‌سازد و ۲۰۰ با `accessToken` و `refreshToken` برمی‌گرداند. شکست اعتبارسنجی یا شکست use case در verify وضعیت ۴۰۰ است. این سناریو شاخهٔ کاربر موجود را اجرا نمی‌کند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2 و §4.3

### شرط قبولی این تست

ورود ناموفق است اگر send یا verify وضعیت غیر از ۲۰۰ بدهد، timeout شود، یا اتصال پیش از پاسخ قطع شود. timeout در گزارش از خطای HTTP جدا برچسب می‌خورد و هر دو در صورت Error rate هستند. تحویل Kafka و نوشته شدن ردیف، جدا از این پاسخ HTTP، شرط قبولی نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ورودهای کامل موفق در ثانیه. صورت: ورودهایی که هر دو گام نشانهٔ موفقیت را دارند. مخرج: طول پنجره | steady state |
| Latency | زمان از آغاز send تا پاسخ verify، بدون Think time بین دو گام. p50، p95، p99، و max | steady state |
| Error rate | ورودهای ناموفق تقسیم بر ورودهای شروع‌شده. send ناموفق، verify را در همان ورود اجرا نمی‌کند | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع که اجراکننده بتواند بخواند | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی ورود کامل و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — اثر قابل‌سنجش این فاز همان نشانهٔ موفقیت HTTP است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری — زمان از دید کلاینت، زمان gateway را هم دارد |
| Redis | نگهداری OTP | داخل اندازه‌گیری |
| PostgreSQL Primary | ساخت کاربر و نشست | داخل اندازه‌گیری |
| Kafka | انتشار رویداد بعد از پاسخ | حاضر و خارج از نتیجه‌گیری — شکست آن HTTP را ناموفق نمی‌کند و این سناریو آن را نمی‌خواند |
| signal-keys-service | در شاخهٔ کاربر تازه صدا زده نمی‌شود | حذف شده — دادهٔ تست آن شاخه را اجرا نمی‌کند |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.3؛ SOURCE: Kafka topics — user-auth-service | version: unversioned | رفتار publish

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربر و نشست ساخته‌شده | از API این فاز قابل حذف نیست. اجرای بعدی شمارهٔ تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. تکرار همان شماره مسیر کاربر موجود را باز می‌کند که خارج از این سناریو است |

## 15. Implementation Notes

- هر کاربر مجازی فقط شمارهٔ خودش را می‌زند. شماره بین کاربرها مشترک نیست.
- فاصلهٔ send تا verify باید کمتر از TTL فعال OTP بماند. Think time خارج از Latency است.
- وضعیت ۴۰۰ در verify هم خطای کد است و هم خطای زیرساخت. این سناریو آن دو را از هم جدا نمی‌کند و هر غیر از ۲۰۰ را ناموفق می‌شمارد.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
