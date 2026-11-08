# پایداری خروج نشست وب

## 1. Scenario ID

`PT.UAS.WLO.LOAD.001`

## 2. Scenario Name

پایداری خروج نشست فعلی وب زیر بار هدف

## 3. Business Objective

آیا مرورگر، زیر بار هدف، نشست وب خودش را می‌بندد و کوکی‌های نشست را از دست می‌دهد؟ اگر این مسیر کند یا ناموفق شود، کاربر وب بعد از خروج هنوز وارد می‌ماند.

## 4. Description

بازیگر کلاینت وب است و از gateway به user-auth-service می‌رسد. واحد کار یک `POST /web/logout` برای نشست فعلی همان مرورگر است. دستگاه این نشست از قبل در signal-keys با بستر `Web` ثبت شده است. هر نشست در پنجره یک‌بار خارج می‌شود. تکرار همان نشست ۴۰۴ می‌دهد و کلاس این سناریو نیست. خروج یک دستگاه به درخواست موبایل سؤال `PT.UAS.DLO.LOAD.001` است. خودِ RPC حذف سؤال `PT.SKS.DEV.LOAD.003` است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- تماس از gateway می‌آید. وب کوکی‌های `accessToken` و `refreshToken` را می‌فرستد. gateway از روی access مقدار `X-User-ID` و `X-Device-ID` را می‌سازد. کلاینت این هدرها را خودش نمی‌گذارد. `Q.UAS.001`
- PostgreSQL هر دو سرویس و Redis سیگنال‌کی پاسخ می‌دهند. user-auth به gRPC سیگنال‌کی می‌رسد.
- هر هدف نشست وبی است که دستگاهش در signal-keys ثبت شده و هنوز حذف نشده است.
- نشست‌های `PT.UAS.DLO.LOAD.001` و سناریوهای QR این اجرا اینجا مصرف نمی‌شوند.
- کد OTP آماده‌سازی خارج از مخزن است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره، برای هر یک از ۲۱۰ کاربر: یک ورود موبایل و سپس یک ورود وب کامل تا `qr/complete` انجام می‌شود. کوکی‌های وب نگه داشته می‌شوند. با همان کوکی‌ها یک `POST /api/signal/v1/keys` زده می‌شود و دستگاه همان نشست با یک کلید یک‌بارمصرف ثبت می‌شود. ثبت باید ۲۰۰ باشد. سقف ۲۰ در پروفایل بار تعداد خروج همزمان است، نه تعداد نشست.
2. اجرای بار: وب `POST /web/logout` را با کوکی‌های همان نشست می‌زند. بدنه ندارد.
3. مشاهده: پاسخ ۲۰۰ است، `data` خالی است، و کوکی‌های `accessToken` و `refreshToken` پاک شده‌اند.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت وب از gateway | `POST /api/auth/v1/web/logout` | HTTP | کوکی نشست وب، بدون بدنه | HTTP ۲۰۰، `data` خالی، و پاک شدن کوکی‌های `accessToken` و `refreshToken` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.12؛ کوکی: Q.UAS.001 |

ساخت نشست و ثبت دستگاه خارج از پنجره‌اند. اجراکننده خودش `LogoutWebDevice` را صدا نمی‌زند. گذردهی روی همین خروج حساب می‌شود.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| نشست وب | ۲۱۰ | یک جفت کوکی برای هر خروج | `qr/complete` در آماده‌سازی | بله | پیش از پنجره |
| دستگاه وب | یکی برای هر نشست | بستر `Web`، همان `deviceId` کوکی | `POST /keys` با کوکی همان نشست | بله | پیش از پنجره |
| کد OTP آماده‌سازی | یک مقدار | کد ثابت تیم QA | خارج از مخزن | خیر | خارج از مخزن |

شمار شروع‌شده ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. هر نشست یک خروج دارد. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر خروج یک کار یک‌باره است و تکرار نمی‌شود. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | not applicable — هر نشست یک خروج دارد |
| Data mix | not applicable — یک کلاس، فقط نشست وب خودش |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

timeout کلاینت gRPC در develop برابر ۵ ثانیه است. این مقدار آستانهٔ قبولی تأخیر نیست. SOURCE: config.develop.yaml | version: unversioned | grpc.user_device.timeout

## 10. Expected Behavior

### رفتار مستند محصول

وب کوکی نشست را می‌فرستد و gateway دستگاه همان access را در `X-Device-ID` می‌گذارد. سرویس اول `LogoutWebDevice` را برای همان کاربر و همان دستگاه صدا می‌زند. سپس refreshهای آن دستگاه پاک می‌شوند، خانوادهٔ توکن باطل می‌شود، کوکی‌های `accessToken` و `refreshToken` با `MaxAge=-1` پاک می‌شوند، و ۲۰۰ با `data` خالی برمی‌گردد. کوکی فقط روی ۲۰۰ پاک می‌شود. `NOT_FOUND` وضعیت ۴۰۴ است. خطای دیگر signal-keys، یا شکست پاکسازی محلی، وضعیت ۴۰۰ است. `user.sessions.logout_requested` ناهمگام است و شکستش پاسخ HTTP را عوض نمی‌کند. user-auth خودش اصلی‌بودن دستگاه را چک نمی‌کند. این سناریو دستگاه غیر وب را نمی‌فرستد.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.12؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §5.2 و §12 بند ۳؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

### شرط قبولی این تست

خروج ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، `data` خالی نباشد، یکی از دو کوکی پاک نشده باشد، timeout شود، یا اتصال پیش از پاسخ قطع شود. ۴۰۰ و ۴۰۴ هر دو ناموفق‌اند. timeout از خطای HTTP جدا برچسب می‌خورد و هر دو در صورت Error rate هستند. تحویل Kafka شرط قبولی نیست.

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
- صحت زیر بار: not applicable — پاک شدن کوکی داخل نشانهٔ موفقیت است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس، خواندن کوکی، و ساخت `X-User-ID` و `X-Device-ID` | داخل اندازه‌گیری |
| signal-keys-service | `LogoutWebDevice` همگام، پیش از پاکسازی محلی | داخل اندازه‌گیری — کندی‌اش داخل Latency همین درخواست است. سقف خود این RPC سؤال `PT.SKS.DEV.LOAD.003` است |
| PostgreSQL Primary کاربر | حذف refresh و باطل کردن خانوادهٔ همان دستگاه | داخل اندازه‌گیری |
| Redis سیگنال‌کی | حذف فیلد دستگاه بعد از commit همان RPC | داخل اندازه‌گیری — شکستش پاسخ این HTTP را ناموفق می‌کند |
| Kafka | `user.sessions.logout_requested` | حاضر و خارج از نتیجه‌گیری — شکست انتشار HTTP را ناموفق نمی‌کند |
| Redis کاربر | کلید replay تا TTL می‌ماند و در این مسیر پاک نمی‌شود | حذف شده |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.12

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| نشست وب و دستگاهش | خود این عملیات آن‌ها را برمی‌دارد و کوکی را پاک می‌کند. اجرای بعدی نشست تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. تکرار همان نشست وضعیت ۴۰۴ می‌دهد |

## 15. Implementation Notes

- کلاینت `X-Device-ID` را در درخواست نمی‌گذارد. اگر دستگاه نشست در signal-keys ثبت نشده باشد پاسخ ۴۰۴ است و این سناریو آن کلاس را نمی‌خواهد.
- این مسیر idempotent نیست. خروج دوم همان نشست ۴۰۴ است و در پنجره اجرا نمی‌شود.
- خطای signal-keys غیر از `NOT_FOUND` اینجا ۴۰۰ است. در `PT.UAS.DLO.LOAD.001` همان نوع خطا ۵۰۰ است. این دو سناریو را با یک انتظار وضعیت قاطی نکنید.
- اسکریپت هنوز ساخته نشده است. ابزار k6 است. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | RSK.UAS.011 | ثبت اولیه. خروج نشست فعلی وب، جدا از خروج دستگاه به درخواست موبایل. وضعیت `ready` با پیش‌فرض D-106 |
| 2026-11-08 | D-101 | ابزار k6 پذیرفته شد. اسکریپت هنوز نوشته نشده است |
