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
- مسیر status از gateway با همان `Authorization: Bearer <tokenPair>` ساختهٔ `qr/anon-token` زده می‌شود. access token موبایل نمی‌خواهد.
- Redis پاسخ می‌دهد.
- توکن‌های `pending` پیش از پنجره ساخته شده‌اند و TTL باقی‌مانده از طول پنجره بیشتر است.
- توکن‌ها با `PT.UAS.QR.LOAD.001` مشترک نیستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک‌بار `qr/anon-token` و سپس `qr/request` با `Authorization: Bearer <tokenPair>` زده می‌شود. `pairingToken` و همان JWT نگه داشته می‌شوند.
2. اجرای بار: هر کاربر مجازی وضعیت همان توکن را می‌خواند.
3. مشاهده: پاسخ ۲۰۰ است و `data.status` برابر `pending` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت وب از gateway | `GET /api/auth/v1/qr/status` | HTTP | توکن `pending` زنده و `Authorization: Bearer <tokenPair>` همان آماده‌سازی | HTTP ۲۰۰ و `status` برابر `pending` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 و §4.9 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| `pairingToken` | یکی برای هر کاربر مجازی | سرویس در آماده‌سازی می‌سازد | پاسخ `qr/request` | بله | پیش از پنجره |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۱۵ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۹۰ ثانیه. در شروع ramp حداقل ۱۵۰ ثانیه از TTL توکن مانده است. منبع: D-106 |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو کار پیاپی یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — فقط وضعیت `pending` |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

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
| Saturation | connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: redis connected_clients <= 160 | پنجره: steady state | منبع: D-106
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
- هر نظرسنجی همان JWT ناشناسی را می‌فرستد که `pairingToken` با آن ساخته شده است.
- Think time خارج از Latency است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
| 2026-11-08 | D-106 | پیش‌فرض بار فاز ۱ نوشته شد و وضعیت ready شد |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
| 2026-11-08 | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
| ۲۰۲۶-۱۱-۱۰ | REST §4.7 | نظرسنجی Bearer همان `tokenPair` را می‌فرستد تا gateway وضعیت را ۴۰۱ ندهد |
