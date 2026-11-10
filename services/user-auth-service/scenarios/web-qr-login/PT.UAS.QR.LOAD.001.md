# پایداری تکمیل ورود وب

## 1. Scenario ID

`PT.UAS.QR.LOAD.001`

## 2. Scenario Name

پایداری تکمیل ورود وب با QR زیر بار هدف

## 3. Business Objective

آیا یک ورود وب، از ساخت توکن جفت‌شدن تا صدور نشست، زیر بار هدف کامل می‌شود؟ اگر این مسیر کند یا ناموفق شود، کلاینت وب وارد محصول نمی‌شود.

## 4. Description

بازیگر وب از gateway توکن ناشناس و توکن جفت‌شدن می‌گیرد. بازیگر موبایل، که نشستش پیش از پنجره ساخته شده، همان توکن را approve می‌کند. سپس وب ورود را complete می‌کند. واحد کار یک ورود وب کامل است. هر کاربر وب یک توکن جفت‌شدن تازه دارد و هر کاربر موبایل در این اجرا فقط یک approve می‌زند، تا شاخهٔ سقف دستگاه هدف تست نباشد. رد شدن روی سقف سؤال `PT.UAS.QR.LOAD.003` است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- گام approve از کلاینت موبایل با هدر `Authorization: Bearer <accessToken>` به gateway می‌رود. `Q.UAS.001` بسته شده است.
- Redis و PostgreSQL پاسخ می‌دهند.
- برای هر ورود وب، یک کاربر موبایل با access token معتبر از مسیر OTP آماده است. ساخت آن کاربر خارج از پنجره است و از شمارهٔ سناریوهای OTP این اجرا استفاده نمی‌کند.
- approve برای این کاربرها ۲۰۰ برمی‌گرداند. دستگاه اضافه ثبت نمی‌شود. سقف دستگاه سؤال `PT.UAS.QR.LOAD.003` است.
- توکن جفت‌شدن این اجرا با اجرای دیگر مشترک نیست.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: ۲۱۰ کاربر موبایل با `otp/send` و `otp/verify` ساخته می‌شوند و access token موبایل نگه داشته می‌شود. سقف ۲۰ در پروفایل بار تعداد ورود وب همزمان است، نه تعداد کاربر موبایل.
2. اجرای بار: هر کاربر وب `qr/anon-token` را می‌زند و `tokenPair` را نگه می‌دارد. سپس `qr/request` و در پایان `qr/complete` را با `Authorization: Bearer <tokenPair>` می‌زند. کاربر موبایل جفت‌شده `qr/approve` را با `Authorization: Bearer <accessToken>` موبایل می‌زند. Think time بین گام‌ها خارج از Latency است و کل دنباله کوتاه‌تر از TTL توکن QR می‌ماند.
3. مشاهده: هر چهار پاسخ ۲۰۰ هستند. complete در `data` فیلدهای `id` و `phoneNumber` و `deviceId` را دارد و کوکی‌های `accessToken` و `refreshToken` را ست می‌کند.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت وب از gateway | `POST /api/auth/v1/qr/anon-token` | HTTP | بدون بدنه | HTTP ۲۰۰ | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 |
| 2 | کلاینت وب از gateway | `POST /api/auth/v1/qr/request` | HTTP | `Authorization: Bearer <tokenPair>` همان پاسخ anon-token | HTTP ۲۰۰ و بودن `pairingToken` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 و §4.8 |
| 3 | کلاینت موبایل از gateway | `POST /api/auth/v1/qr/approve` | HTTP | `Authorization: Bearer`، یک approve برای هر کاربر موبایل | HTTP ۲۰۰ | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.10؛ هدر: Q.UAS.001 |
| 4 | کلاینت وب از gateway | `POST /api/auth/v1/qr/complete` | HTTP | همان `pairingToken` پس از approve و `Authorization: Bearer <tokenPair>` | HTTP ۲۰۰، بودن `id` و `phoneNumber` و `deviceId`، و ست شدن کوکی `accessToken` و `refreshToken` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 و §4.11 |

نظرسنجی وضعیت واحد کار این سناریو نیست و در `PT.UAS.QR.LOAD.002` است. گذردهی روی ورود وب کامل حساب می‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل و access token | ۲۱۰ | یک approve برای هر کاربر | ورود OTP در آماده‌سازی | بله | پیش از پنجره |
| `pairingToken` | یکی در هر ورود وب | سرویس می‌سازد | پاسخ `qr/request` | بله، برای هر ورود وب | داخل تست |
| کد OTP آماده‌سازی | یک مقدار | کد ثابت تیم QA | خارج از مخزن | خیر | خارج از مخزن |

تعداد ورود وب ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. برای هر ورود یک کاربر موبایل جدا آماده می‌شود. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر ورود یک کار یک‌باره است و تکرار نمی‌شود. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین گام‌های یک ورود. سه فاصله روی هم ۳ ثانیه است و از TTL برابر ۲۰۰ ثانیه کوتاه‌تر است. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — یک کلاس ورود وب |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

TTL توکن QR در develop برابر ۲۰۰ ثانیه است. SOURCE: config.develop.yaml | version: unversioned | auth.qr_expire_seconds. سقف دستگاه ثانویه در develop برابر ۲ است. این سناریو با یک approve برای هر کاربر موبایل آن شاخه را هدف نمی‌گیرد و کاربران `PT.UAS.QR.LOAD.003` را مصرف نمی‌کند. SOURCE: config.develop.yaml | version: unversioned | auth.qr_max_secondary_devices

## 10. Expected Behavior

### رفتار مستند محصول

`qr/anon-token` بدون احراز ۲۰۰ و یک JWT در `data.tokenPair` می‌دهد. سرویس برای `qr/request` و `qr/complete` احراز تعریف نکرده است. gateway این دو را بدون همان JWT با ۴۰۱ برمی‌گرداند، پس کلاینت آن را در `Authorization: Bearer` می‌فرستد. approve با هویت موبایل توکن `pending` را `approved` می‌کند و ۲۰۰ با `data` خالی می‌دهد. complete پس از approve کوکی‌های `accessToken` و `refreshToken` را می‌گذارد و ۲۰۰ با `id` و `phoneNumber` و `deviceId` می‌دهد. خطاهای use case این مسیرها، به‌جز نقش نادرست approve که ۴۰۱ است، در سند به ۴۰۰ یا ۵۰۰ نگاشت شده‌اند. این سناریو فقط مسیر ۲۰۰ را موفقیت می‌داند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.7، §4.8، §4.10، §4.11

### شرط قبولی این تست

ورود وب ناموفق است اگر هر یک از چهار پاسخ وضعیت غیر از ۲۰۰ بدهد، timeout شود، اتصال قطع شود، بدنهٔ complete فیلدهای بالا را نداشته باشد، یا کوکی‌های `accessToken` و `refreshToken` ست نشده باشند. ۴۰۰ مربوط به دستگاه signal-keys هم ناموفق شمرده می‌شود؛ این سناریو آن شاخه را تفسیر یا جدا نمی‌کند.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ورودهای وب کامل موفق در ثانیه | steady state |
| Latency | زمان از آغاز `qr/anon-token` تا پاسخ `qr/complete`، بدون Think time بین گام‌ها. p50، p95، p99، و max | steady state |
| Error rate | ورودهای وب ناموفق تقسیم بر ورودهای شروع‌شده | steady state |
| Saturation | نشست client backend روی PostgreSQL Primary و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 و redis connected_clients <= 160 | پنجره: steady state | منبع: D-106
- صحت زیر بار: not applicable — اثر قابل‌سنجش این فاز همان نشانهٔ موفقیت HTTP است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و اعتبارسنجی access token در approve | داخل اندازه‌گیری |
| Redis | توکن ناشناس و حالت QR | داخل اندازه‌گیری |
| PostgreSQL Primary | صدور نشست وب در complete | داخل اندازه‌گیری |
| signal-keys-service | approve داخل سرویس `CountUserDevices` را صدا می‌زند | حاضر و خارج از نتیجه‌گیری — باید چنان پاسخ دهد که HTTP برابر ۲۰۰ شود؛ ظرفیت خودش سؤال این سناریو نیست |
| Kafka | complete در سند رویداد ورود منتشر نمی‌کند | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.10 و §4.11

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربر موبایل، نشست وب، و توکن QR | کاربر و نشست از API این فاز حذف نمی‌شوند. توکن QR با TTL یا پس از complete از Redis می‌رود. اجرای بعدی کاربر و توکن تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- ساخت کاربر موبایل کار زمینه‌ای است و داخل Latency ورود وب نیست.
- approve فقط هدر `Authorization: Bearer <accessToken>` موبایل را می‌فرستد. کوکی وب و JWT ناشناس روی این گام نیستند.
- `qr/request` و `qr/complete` همان `tokenPair` را در `Authorization: Bearer` می‌فرستند. کوکی بین این گام‌ها پاک می‌شود تا JWT موبایل با JWT ناشناس قاطی نشود.
- یک کاربر موبایل بیش از یک approve در این اجرا نمی‌زند.
- FLOWS جریان B گام `qr/anon-token` را اختیاری می‌داند و `qr/status` را بین request و complete می‌گذارد. poll سؤال `PT.UAS.QR.LOAD.002` است. این سناریو همان چهار گام قبلی را می‌سنجد.
- Think time خارج از Latency است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | — | ثبت اولیه |
| 2026-11-08 | Q.UAS.001 | هدر Bearer برای approve و نام کوکی‌های complete نوشته شد |
| 2026-11-08 | D-106 | پیش‌فرض بار فاز ۱ نوشته شد و وضعیت ready شد |
| 2026-11-08 | Q.UAS.003 | شاخهٔ سقف دستگاه به `PT.UAS.QR.LOAD.003` ارجاع شد |
| 2026-11-08 | Q.UAS.004 | ترتیب FLOWS با همین چهار گام سازگار است. poll جدا ماند |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
| 2026-11-08 | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
| ۲۰۲۶-۱۱-۱۰ | REST §4.7 | `tokenPair` روی `qr/request` و `qr/complete` فرستاده می‌شود تا gateway این دو را ۴۰۱ ندهد |
