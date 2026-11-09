# پایداری چرخش نشست‌های مستقل

## 1. Scenario ID

`PT.UAS.REF.LOAD.001`

## 2. Scenario Name

پایداری چرخش نشست‌های مستقل زیر بار هدف

## 3. Business Objective

آیا نشست‌های جدا، زیر بار هدف، refresh خود را می‌چرخانند و نشست را ادامه می‌دهند؟ اگر این مسیر کند یا ناموفق شود، کلاینت بعد از پایان access token از محصول بیرون می‌افتد.

## 4. Description

هر کاربر مجازی نشست خودش را دارد و فقط refresh همان نشست را می‌فرستد. واحد کار یک چرخش موفق است. بعد از موفقیت، تکرار بعدی همان کاربر جانشین را می‌فرستد، نه توکن سوخته را. دو کلاس درخواست در اجرا هست: Mobile با بدنه، و Web با کوکی. سهم این دو کلاس در سند نیامده است. ارائهٔ همزمان یک توکن سؤال `PT.UAS.REF.STRESS.001` است. تکرار همان توکن چرخیده‌شده داخل grace سؤال `PT.UAS.REF.LOAD.002` است، نه این فایل.

## 5. Preconditions

- محیط اجرا `D-102` است.
- `token/refresh` از gateway در دسترس است. این مسیر access token نمی‌خواهد؛ هویت از خود refresh است.
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- نشست‌ها پیش از پنجره ساخته شده‌اند: Mobile از OTP، Web از QR. ساخت نشست خارج از پنجره است و دادهٔ سناریوهای دیگر را برنمی‌دارد.
- سیاست refresh محیط، همان مقدار سند است: `family`. این سناریو توکن را دستکاری نمی‌کند و شاخهٔ revoke را هدف نمی‌گیرد.

SOURCE: config.develop.yaml | version: unversioned | auth.refresh_policy

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست Mobile یا Web ساخته می‌شود و refresh اولیه نگه داشته می‌شود.
2. اجرای بار: کاربر refresh جاری خودش را به `token/refresh` می‌دهد. Mobile فقط بدنه می‌فرستد. Web فقط کوکی می‌فرستد. پس از ۲۰۰، refresh جانشین جایگزین refresh جاری همان کاربر می‌شود.
3. مشاهده: پاسخ ۲۰۰ است. Mobile در بدنه `accessToken` و `refreshToken` دارد. Web بدنهٔ `data` خالی دارد و کوکی‌های `accessToken` و `refreshToken` را تازه می‌کند.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/token/refresh` | HTTP | بدنهٔ `refreshToken`، بدون کوکی refresh | HTTP ۲۰۰ و بودن هر دو توکن در `data` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.13 |
| 1 | کلاینت وب از gateway | `POST /api/auth/v1/token/refresh` | HTTP | کوکی `refreshToken`، بدون بدنه و بدون هدر Bearer | HTTP ۲۰۰، `data` خالی، و تازه‌شدن کوکی‌های `accessToken` و `refreshToken` | SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §3؛ نام کوکی: Q.UAS.001 |

اگر هر دو منبع حاضر باشند بدنه برنده است. هر کلاس فقط منبع خودش را می‌فرستد تا این قاعده کلاس را عوض نکند.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست Mobile | سهم Mobile از کاربرها | یک زنجیره برای هر کاربر | OTP در آماده‌سازی | بله | پیش از پنجره، سپس جانشین داخل تست |
| نشست Web | سهم Web از کاربرها | یک زنجیره برای هر کاربر | QR در آماده‌سازی | بله | پیش از پنجره، سپس جانشین داخل تست |

سهم دو کلاس برابر است: ۱۰ نشست Mobile و ۱۰ نشست Web. منبع: D-106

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
| Data mix | ۵۰٪ Mobile و ۵۰٪ Web، یعنی ۱۰ نشست از هر کلاس. منبع: D-106 |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

چرخش موفق توکن قبلی را superseded می‌کند، جانشین را در PostgreSQL و سپس در replay می‌نویسد، و access تازه می‌دهد. Mobile جفت توکن را در بدنه می‌دهد. Web کوکی‌های `accessToken` و `refreshToken` را عوض می‌کند و `data` خالی برمی‌گرداند. خطای دامنه ۴۰۱ است و خطای زیرساخت ۵۰۰ با `Retry-After`. مسیر grace در این سناریو هدف نیست، چون هر کاربر بعد از موفقیت جانشین را می‌فرستد.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.13؛ SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §3 و §4

### شرط قبولی این تست

چرخش ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، timeout شود، اتصال قطع شود، یا نشانهٔ کلاس خودش در بدنه یا کوکی نباشد. ۴۰۱ و ۵۰۰ هر دو ناموفق‌اند. خواندن متریک داخلی یا شمارش ردیف شرط این فاز نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد چرخش‌های موفق در ثانیه، از هر دو کلاس | steady state |
| Latency | زمان همان درخواست، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | چرخش‌های ناموفق تقسیم بر چرخش‌های تلاش‌شده | steady state |
| Saturation | نشست client backend روی PostgreSQL Primary این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 | پنجره: steady state | منبع: D-106
- صحت زیر بار: not applicable — اثر قابل‌سنجش این فاز همان نشانهٔ موفقیت HTTP است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| PostgreSQL Primary | قفل ردیف، ساخت جانشین، supersede | داخل اندازه‌گیری |
| Redis | نوشتن replay بعد از commit | داخل اندازه‌گیری — شکست این نوشتن در سند fail-open است و به‌تنهایی HTTP را ناموفق نمی‌کند |
| Kafka | در چرخش موفق رویدادی در سند این مسیر نیست | حذف شده |
| signal-keys-service | در چرخش صدا زده نمی‌شود | حذف شده |

SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §4 و §5

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف refresh و کلید replay | job پاکسازی در این فاز اجرا نمی‌شود. ردیف superseded می‌ماند. اجرای بعدی نشست تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. انباشت همین ردیف سؤال `PT.UAS.REF.SOAK.001` است |

## 15. Implementation Notes

- refresh یک کاربر را همزمان از دو جا نفرستید. همزمانی یک توکن سناریوی STRESS است.
- Web و Mobile را در یک درخواست قاطی نکنید، چون بدنه بر کوکی مقدم است.
- Think time خارج از Latency است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
| 2026-11-08 | Q.UAS.001 | نام کوکی‌های پاسخ وب `accessToken` و `refreshToken` نوشته شد |
| 2026-11-08 | PT.UAS.REF.LOAD.002 | مرز این سناریو با تکرار داخل grace روشن شد |
| 2026-11-08 | D-106 | پیش‌فرض بار فاز ۱ نوشته شد و وضعیت ready شد |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
| 2026-11-08 | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
