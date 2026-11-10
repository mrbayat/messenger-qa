# رد شدن تأیید QR روی سقف دستگاه ثانویه

## 1. Scenario ID

`PT.UAS.QR.LOAD.003`

## 2. Scenario Name

پایداری رد شدن approve وقتی دستگاه ثانویه به سقف رسیده است

## 3. Business Objective

آیا کاربر موبایلی که از قبل به سقف دستگاه ثانویه رسیده، زیر بار هدف approve تازه را با ۴۰۰ پس می‌زند و توکن جفت‌شدن را approved نمی‌کند؟ اگر این رد شدن کند شود یا به‌اشتباه ۲۰۰ بدهد، یا ورود وب اضافه ساخته می‌شود یا کلاینت منتظر خطایی می‌ماند که نمی‌آید.

## 4. Description

بازیگر وب یک توکن `pending` می‌سازد. بازیگر موبایل همان توکن را approve می‌کند. واحد کار همین دو گام است. کاربر موبایل در شروع پنجره ۳ دستگاه ثبت‌شده در signal-keys دارد: دستگاه نشست موبایل و دو دستگاه وب. با این شمار، دستگاه ثانویه به سقف develop رسیده و approve باید ۴۰۰ بدهد. ورود وب موفق سؤال `PT.UAS.QR.LOAD.001` است و این فایل آن را عوض نمی‌کند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- approve از کلاینت موبایل با `Authorization: Bearer <accessToken>` به gateway می‌رود. `Q.UAS.001`
- Redis هر دو سرویس و PostgreSQL هر دو سرویس پاسخ می‌دهند. user-auth به gRPC سیگنال‌کی می‌رسد.
- هر کاربر این اجرا، پیش از پنجره، ۳ دستگاه ثبت‌شده دارد و یک approve آزمایشی برایش ۴۰۰ داده و وضعیت توکن `pending` مانده است.
- کاربران `PT.UAS.QR.LOAD.001` و شماره‌های سناریوهای OTP این اجرا اینجا مصرف نمی‌شوند.
- کد OTP آماده‌سازی خارج از مخزن است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره، برای هر یک از ۲۱۰ کاربر:
   1. `otp/send` و `otp/verify` نشست موبایل را می‌سازد. با Bearer همان نشست یک `POST /api/signal/v1/keys` دستگاه موبایل را ثبت می‌کند.
   2. دو بار ورود وب کامل انجام می‌شود: `qr/request`، `qr/approve` با همان موبایل، `qr/complete`. هر complete باید ۲۰۰ باشد. بعد از هر complete، با کوکی همان نشست وب یک `POST /api/signal/v1/keys` زده می‌شود. بدنهٔ هر ثبت یک کلید یک‌بارمصرف دارد.
   3. probe: یک `qr/request` و `qr/approve` دیگر. approve باید ۴۰۰ باشد و `qr/status` همان توکن `pending` بماند. اگر approve مقدار ۲۰۰ بدهد، Replica هنوز شمار را زیر سقف دیده و پنجره برای این کاربر شروع نمی‌شود.
2. اجرای بار: برای هر کاربر یک `qr/anon-token`، سپس `qr/request` با `Authorization: Bearer <tokenPair>`، و پس از Think time یک `qr/approve`.
3. مشاهده: request وضعیت ۲۰۰ و `pairingToken` دارد. approve وضعیت ۴۰۰ است. `qr/status` همان توکن را `pending` نشان می‌دهد.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت وب از gateway | `POST /api/auth/v1/qr/request` | HTTP | `Authorization: Bearer <tokenPair>` | HTTP ۲۰۰ و بودن `pairingToken` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 و §4.8 |
| 2 | کلاینت موبایل از gateway | `POST /api/auth/v1/qr/approve` | HTTP | Bearer موبایل، کاربر با ۳ دستگاه ثبت‌شده | HTTP ۴۰۰ | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.10؛ هدر: Q.UAS.001 |
| 3 | کلاینت وب از gateway | `GET /api/auth/v1/qr/status` | HTTP | همان `pairingToken` و `Authorization: Bearer <tokenPair>` | HTTP ۲۰۰ و `status` برابر `pending` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 و §4.9 |

ثبت دستگاه، دو ورود وب آماده‌سازی، و approve آزمایشی خارج از پنجره‌اند. `qr/anon-token` داخل پنجره فقط برای ساخت JWT همان `qr/request` است و `qr/complete` در پنجره نیست. گذردهی روی رد شدن کامل حساب می‌شود: هر سه نشانهٔ بالا با هم.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل | ۲۱۰ | یک کاربر برای هر رد شدن | ورود OTP در آماده‌سازی | بله | پیش از پنجره |
| دستگاه signal-keys | ۳ برای هر کاربر | ۱ موبایل و ۲ وب | `POST /keys` بعد از نشست همان دستگاه | بله، در محدودهٔ کاربر | پیش از پنجره |
| `pairingToken` | یکی در هر رد شدن | سرویس می‌سازد | پاسخ `qr/request` داخل پنجره | بله | داخل تست |
| کد OTP آماده‌سازی | یک مقدار | کد ثابت تیم QA | خارج از مخزن | خیر | خارج از مخزن |

شمار شروع‌شده ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. منبع: D-106

سقف develop برابر ۲ دستگاه ثانویه است. شمار ثانویه برابر `CountUserDevices − 1` است و از صفر کمتر نمی‌شود. approve فقط وقتی مجاز است که این شمار از ۲ کمتر باشد. با ۳ دستگاه، شمار ثانویه ۲ است و approve باید ۴۰۰ بدهد. با ۲ دستگاه، شمار ثانویه ۱ است و approve هنوز ۲۰۰ است. SOURCE: config.develop.yaml | version: unversioned | auth.qr_max_secondary_devices؛ SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.10؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §5.2

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر کاربر در پنجره یک رد شدن دارد و تکرار نمی‌شود. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین request و approve. خارج از Latency و کوتاه‌تر از TTL توکن برابر ۲۰۰ ثانیه. منبع: D-106 |
| Data mix | not applicable — یک کلاس، هر کاربر با ۳ دستگاه |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

TTL توکن QR در develop برابر ۲۰۰ ثانیه است. SOURCE: config.develop.yaml | version: unversioned | auth.qr_expire_seconds. این مقدار آستانهٔ قبولی تأخیر نیست.

## 10. Expected Behavior

### رفتار مستند محصول

`qr/request` توکن `pending` می‌سازد و ۲۰۰ می‌دهد. approve پیش از تغییر Redis، `CountUserDevices` را صدا می‌زند. اگر شمار ثانویه از سقف کمتر نباشد، پاسخ ۴۰۰ است و توکن `pending` می‌ماند. بدنهٔ این ۴۰۰ کد خطا ندارد و `{ "data": {} }` است. `qr/complete` دستگاه وب را در signal-keys ثبت نمی‌کند؛ ثبت با `POST /keys` بعد از نشست انجام می‌شود. `CountUserDevices` برای کاربر بدون دستگاه `OK` و شمار ۰ است، نه `NOT_FOUND`. این سناریو آن کلاس را نمی‌سازد.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §1.2 و §4.8 و §4.10 و §4.11؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §8؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

### شرط قبولی این تست

رد شدن ناموفق است اگر request غیر از ۲۰۰ باشد، approve غیر از ۴۰۰ باشد، status غیر از `pending` باشد، timeout شود، یا اتصال قطع شود. ۲۰۰ روی approve ناموفق است، چون سقف را رد نکرده. timeout از خطای HTTP جدا برچسب می‌خورد و هر دو در صورت Error rate هستند.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد رد شدن‌های کامل موفق در ثانیه. صورت: کارهایی که هر سه نشانه را دارند. مخرج: طول پنجره | steady state |
| Latency | زمان از آغاز `qr/anon-token` تا پاسخ approve، بدون Think time. خواندن status داخل Latency نیست. p50، p95، p99، و max | steady state |
| Error rate | رد شدن‌های ناموفق تقسیم بر رد شدن‌های شروع‌شده. request ناموفق، approve را در همان کار اجرا نمی‌کند | steady state |
| Saturation | connected_clients روی Redis کاربر و نشست client backend روی Replica سیگنال‌کی، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: user-auth redis connected_clients <= 160 و signal-keys replica client backends <= 32 | پنجره: steady state | منبع: D-106
- صحت زیر بار: status برابر `pending` در نشانهٔ موفقیت گام ۳ است و جدا از Error rate آستانه ندارد

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و اعتبارسنجی Bearer در approve | داخل اندازه‌گیری |
| Redis کاربر | ساخت توکن و خواندن status | داخل اندازه‌گیری |
| signal-keys-service | `CountUserDevices` همگام داخل approve، خواندن از Replica | داخل اندازه‌گیری — کندی‌اش داخل Latency همین approve است. اجراکننده این RPC را مستقیم نمی‌زند. `D-107` |
| PostgreSQL Primary کاربر | در این شاخه نشست نوشته نمی‌شود | حذف شده — approve ناموفق Redis را approved نمی‌کند و complete صدا زده نمی‌شود |
| Kafka | approve رویداد ورود منتشر نمی‌کند | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.10؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربر، سه دستگاه، نشست وب، و توکن `pending` | کاربر و دستگاه از API این فاز حذف نمی‌شوند. توکن با TTL از Redis می‌رود. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. همین کاربر در اجرای بعدی همچنان روی سقف است و برای `PT.UAS.QR.LOAD.001` قابل استفاده نیست |

## 15. Implementation Notes

- هر کاربر در پنجره یک توکن تازه دارد. approve آزمایشیِ آماده‌سازی داخل Latency نیست.
- بدنهٔ ۴۰۰ نوع خطا را جدا نمی‌کند. کلاس سقف با ۳ دستگاه و probe پیش از پنجره بسته می‌شود.
- `qr/status` برای توکن گم‌شده هم ۲۰۰ است و `expired` برمی‌گرداند. این سناریو آن را ناموفق می‌شمارد.
- ثبت دستگاه وب با کوکی نشست complete است. کلاینت `X-Device-ID` را خودش نمی‌گذارد.
- ترتیب کلاینت برای رد شدن، request سپس approve است. شمار دستگاه از REST §4.10 می‌آید: `CountUserDevices − 1`. نمودار FLOWS این شمار را از جدول محلی `user_devices` کشیده است و این سناریو آن جدول را پر نمی‌کند.
- Think time خارج از Latency است. خواندن status هم خارج از Latency است.
- `qr/request` و `qr/status` همان `tokenPair` را در `Authorization: Bearer` می‌فرستند. approve فقط Bearer موبایل را می‌فرستد.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | Q.UAS.003 | ثبت اولیه. رد شدن approve روی سقف دستگاه ثانویه، جدا از ورود وب ۲۰۰. وضعیت `ready` با پیش‌فرض D-106 |
| 2026-11-08 | Q.UAS.004 | ترتیب کلاینت با FLOWS یکی است. منبع شمار دستگاه REST ماند |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
| 2026-11-08 | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
| 2026-11-09 | D-107 | ارجاع به اسکریپت مستقیم `CountUserDevices` برداشته شد. زمان RPC داخل همین approve می‌ماند |
| ۲۰۲۶-۱۱-۱۰ | REST §4.7 | `qr/request` و `qr/status` Bearer همان `tokenPair` را می‌فرستند تا gateway آن‌ها را ۴۰۱ ندهد |
