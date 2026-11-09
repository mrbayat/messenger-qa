# پایداری خروج یک دستگاه از موبایل

## 1. Scenario ID

`PT.UAS.DLO.LOAD.001`

## 2. Scenario Name

پایداری خروج یک دستگاه وب، به درخواست موبایل، زیر بار هدف

## 3. Business Objective

آیا موبایل، زیر بار هدف، یک دستگاه وب همان کاربر را خارج می‌کند و نشست محلی آن دستگاه را می‌بندد؟ اگر این مسیر کند یا ناموفق شود، نشست وب بعد از خروج از داخل اپ موبایل باز می‌ماند.

## 4. Description

بازیگر کلاینت موبایل است و از gateway به user-auth-service می‌رسد. واحد کار یک `POST /devices/logout` برای یک `deviceId` وب است. دستگاه هدف از قبل در signal-keys با بستر `Web` ثبت شده است. هر دستگاه در پنجره یک‌بار خارج می‌شود. تکرار همان دستگاه ۴۰۴ می‌دهد و کلاس این سناریو نیست. خروج خود نشست وب سؤال `PT.UAS.WLO.LOAD.001` است. خودِ RPC را اجراکننده صدا نمی‌زند. `D-107`

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس از gateway می‌آید. موبایل `Authorization: Bearer <accessToken>` می‌فرستد. `Q.UAS.001`
- PostgreSQL هر دو سرویس و Redis سیگنال‌کی پاسخ می‌دهند. user-auth به gRPC سیگنال‌کی می‌رسد.
- هر هدف یک دستگاه وب ثبت‌شدهٔ همان کاربر است. دستگاه نشست موبایل هدف این فراخوان نیست.
- کاربران و دستگاه‌های `PT.UAS.WLO.LOAD.001` و سناریوهای QR این اجرا اینجا مصرف نمی‌شوند.
- کد OTP آماده‌سازی خارج از مخزن است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره، برای هر یک از ۲۱۰ کاربر: `otp/send` و `otp/verify` نشست موبایل را می‌سازد. سپس یک ورود وب کامل تا `qr/complete` انجام می‌شود. `deviceId` پاسخ complete نگه داشته می‌شود. با کوکی همان نشست وب یک `POST /api/signal/v1/keys` زده می‌شود و همان دستگاه با یک کلید یک‌بارمصرف ثبت می‌شود. ثبت باید ۲۰۰ باشد. سقف ۲۰ در پروفایل بار تعداد خروج همزمان است، نه تعداد کاربر.
2. اجرای بار: موبایل `POST /devices/logout` را با Bearer خودش و بدنهٔ `{ deviceId }` همان دستگاه وب می‌زند. کوکی refresh فرستاده نمی‌شود.
3. مشاهده: پاسخ ۲۰۰ است و `data` خالی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/devices/logout` | HTTP | Bearer موبایل، `deviceId` دستگاه وب ثبت‌شده | HTTP ۲۰۰ و `data` خالی | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.5؛ هدر: Q.UAS.001 |

ساخت نشست و ثبت دستگاه خارج از پنجره‌اند. اجراکننده خودش `LogoutWebDevice` را صدا نمی‌زند. گذردهی روی همین خروج حساب می‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل و access token | ۲۱۰ | یک Bearer برای هر خروج | ورود OTP در آماده‌سازی | بله | پیش از پنجره |
| دستگاه وب | یکی برای هر کاربر | بستر `Web`، ثبت‌شده در signal-keys | `deviceId` پاسخ `qr/complete` و سپس `POST /keys` | بله | پیش از پنجره |
| کد OTP آماده‌سازی | یک مقدار | کد ثابت تیم QA | خارج از مخزن | خیر | خارج از مخزن |

شمار شروع‌شده ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. هر دستگاه یک خروج دارد. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر خروج یک کار یک‌باره است و تکرار نمی‌شود. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | not applicable — هر دستگاه یک خروج دارد |
| Data mix | not applicable — یک کلاس، فقط دستگاه وب |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

timeout کلاینت gRPC در develop برابر ۵ ثانیه است. این مقدار آستانهٔ قبولی تأخیر نیست. SOURCE: config.develop.yaml | version: unversioned | grpc.user_device.timeout

## 10. Expected Behavior

### رفتار مستند محصول

موبایل با نقش `user.mobile` یک `deviceId` می‌فرستد. سرویس اول `LogoutWebDevice` را صدا می‌زند. دستگاه باید در signal-keys باشد و بسترش `Web` باشد. سپس refreshهای همان دستگاه پاک می‌شوند، خانوادهٔ توکن همان دستگاه باطل می‌شود، و ۲۰۰ با `data` خالی برمی‌گردد. `NOT_FOUND` وضعیت ۴۰۴ است. خطای دیگر signal-keys، یا شکست پاکسازی محلی، وضعیت ۵۰۰ است. این مسیر `user.logged_out` منتشر نمی‌کند. `user.sessions.logout_requested` ناهمگام است و شکستش پاسخ HTTP را عوض نمی‌کند. user-auth خودش اصلی‌بودن دستگاه را چک نمی‌کند. بستر غیر وب را signal-keys رد می‌کند و اینجا ۵۰۰ دیده می‌شود. این سناریو آن کلاس را نمی‌سازد.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.5؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §5.2 و §12 بند ۳؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

### شرط قبولی این تست

خروج ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، `data` خالی نباشد، timeout شود، یا اتصال پیش از پاسخ قطع شود. ۴۰۴ و ۵۰۰ هر دو ناموفق‌اند. timeout از خطای HTTP جدا برچسب می‌خورد و هر دو در صورت Error rate هستند. تحویل Kafka شرط قبولی نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خروج‌های موفق در ثانیه | steady state |
| Latency | زمان همان درخواست، شامل انتظار `LogoutWebDevice`. p50، p95، p99، و max | steady state |
| Error rate | خروج‌های ناموفق تقسیم بر خروج‌های شروع‌شده | steady state |
| Saturation | نشست client backend روی Primary کاربر و روی Primary سیگنال‌کی، و connected_clients روی Redis سیگنال‌کی، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: user-auth primary client backends <= 16، و signal-keys primary client backends <= 16 و redis connected_clients <= 40 | پنجره: steady state | منبع: D-106
- صحت زیر بار: not applicable — اثر قابل‌سنجش این سناریو همان نشانهٔ موفقیت HTTP است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و اعتبارسنجی Bearer | داخل اندازه‌گیری |
| signal-keys-service | `LogoutWebDevice` همگام، پیش از پاکسازی محلی | داخل اندازه‌گیری — کندی‌اش داخل Latency همین درخواست است. اجراکننده این RPC را مستقیم نمی‌زند. `D-107` |
| PostgreSQL Primary کاربر | حذف refresh و باطل کردن خانوادهٔ همان دستگاه | داخل اندازه‌گیری |
| Redis سیگنال‌کی | حذف فیلد دستگاه بعد از commit همان RPC | داخل اندازه‌گیری — شکستش پاسخ این HTTP را ناموفق می‌کند |
| Kafka | `user.sessions.logout_requested` | حاضر و خارج از نتیجه‌گیری — شکست انتشار HTTP را ناموفق نمی‌کند |
| Redis کاربر | کلید replay تا TTL می‌ماند و در این مسیر پاک نمی‌شود | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.5

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| دستگاه وب و نشست محلی‌اش | خود این عملیات آن‌ها را برمی‌دارد. کاربر موبایل از API این فاز حذف نمی‌شود. اجرای بعدی دستگاه تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. تکرار همان `deviceId` وضعیت ۴۰۴ می‌دهد |

## 15. Implementation Notes

- `deviceId` بدنه شناسهٔ دستگاه وب آماده‌سازی است، نه دستگاه نشست موبایل.
- این مسیر idempotent نیست. خروج دوم همان دستگاه ۴۰۴ است و در پنجره اجرا نمی‌شود.
- نمودار FLOWS جدول محلی `user_devices` را شرط این مسیر گذاشته است. قرارداد endpoint در REST §4.5 است و این سناریو آن جدول را پر نمی‌کند.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | RSK.UAS.011 | ثبت اولیه. خروج یک دستگاه وب به درخواست موبایل، جدا از خروج خود وب. وضعیت `ready` با پیش‌فرض D-106 |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
| 2026-11-08 | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
| 2026-11-09 | D-107 | ارجاع به اسکریپت مستقیم `LogoutWebDevice` برداشته شد. زمان RPC داخل همین HTTP می‌ماند |
