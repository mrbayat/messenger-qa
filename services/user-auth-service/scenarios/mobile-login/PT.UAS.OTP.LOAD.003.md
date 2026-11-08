# پایداری ورود مجدد کاربر موجود

## 1. Scenario ID

`PT.UAS.OTP.LOAD.003`

## 2. Scenario Name

پایداری ورود مجدد موبایل برای شمارهٔ دارای حساب

## 3. Business Objective

آیا شماره‌ای که از قبل کاربر است، زیر بار هدف دوباره وارد می‌شود و نشست موبایل تازه می‌گیرد؟ این verify، پیش از صدور توکن، دستگاه‌های او را در signal-keys پاک می‌کند و نشست‌های محلی را هم پاک می‌کند. اگر این مسیر کند یا ناموفق شود، کاربر موجود به محصول برنمی‌گردد.

## 4. Description

بازیگر کلاینت موبایل است و از gateway به user-auth-service می‌رسد. واحد کار یک ورود کامل است: `otp/send` و سپس `otp/verify` برای همان شماره. شماره در شروع پنجره در `users` هست و دقیقاً یک دستگاه ثبت‌شده در signal-keys دارد. verify این شماره شاخهٔ کاربر تازه را اجرا نمی‌کند. هر شماره در پنجره یک‌بار وارد می‌شود. تکرار همان شماره بعد از موفقیت، دوباره کاربر موجود است، ولی دستگاهش دیگر نیست و کلاس این سناریو را عوض می‌کند. کد OTP خارج از مخزن است و در این فایل نوشته نمی‌شود.

ورود اول بدون حساب سؤال `PT.UAS.OTP.LOAD.001` است. خودِ RPC حذف دستگاه سؤال `PT.SKS.DEV.LOAD.004` است.

## 5. Preconditions

- محیط اجرا `D-102` است. نام محیط تا پذیرش آن تصمیم این‌جا نوشته نمی‌شود.
- `otp/send` و `otp/verify` از gateway می‌آیند و در سند سرویس access token نمی‌خواهند.
- Redis و PostgreSQL هر دو سرویس پاسخ می‌دهند. user-auth به gRPC سیگنال‌کی می‌رسد. Kafka می‌تواند حاضر باشد؛ تحویل رویداد شرط این سناریو نیست.
- هر شماره پیش از پنجره کاربر است، روی Replica دیده می‌شود، OTP فعال ندارد، و دقیقاً یک دستگاه در signal-keys دارد.
- مقدار `otpCode` خارج از مخزن در اختیار اجراست.
- این اجرا شمارهٔ `PT.UAS.OTP.LOAD.001` و دستگاه سناریوهای signal-keys را مصرف نمی‌کند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای ۲۱۰ شمارهٔ تازه، یک‌بار `otp/send` و `otp/verify` زده می‌شود تا کاربر و نشست موبایل ساخته شود. با همان `Authorization: Bearer <accessToken>` یک `POST /api/signal/v1/keys` زده می‌شود و دستگاه همان نشست ثبت می‌شود. بدنه یک کلید یک‌بارمصرف دارد. سپس دو شرط برقرار می‌شود: `POST /api/auth/v1/check-user` با Bearer همان نشست برای همان شماره `exists: true` برمی‌گرداند، و کلید `auth:otp:mobile:<contact>` در Redis نیست. هر دو بیرون از پنجره‌اند. سقف ۲۰ در پروفایل بار تعداد ورود همزمان پنجره است، نه تعداد شماره.
2. اجرای بار: هر شماره `otp/send` می‌زند. بعد از Think time، و پیش از پایان TTL همان OTP، `otp/verify` را با همان شماره و کد ثابت می‌زند.
3. مشاهدهٔ نشانهٔ موفقیت: هر دو پاسخ وضعیت ۲۰۰ دارند. بدنهٔ verify فیلدهای `accessToken` و `refreshToken` را دارد.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/otp/send` | HTTP | شمارهٔ دارای کاربر و بدون OTP فعال | HTTP ۲۰۰ | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.2 |
| 2 | کلاینت موبایل از gateway | `POST /api/auth/v1/otp/verify` | HTTP | همان شماره و کد ثابت، کاربر از قبل موجود | HTTP ۲۰۰ و بودن `accessToken` و `refreshToken` در `data` | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.3 |

ساخت کاربر، ثبت دستگاه، و `check-user` خارج از پنجره‌اند و در گذردهی شمرده نمی‌شوند. گذردهی روی ورود کامل حساب می‌شود، نه روی تک‌درخواست. اجراکننده خودش `DeleteUser` را صدا نمی‌زند.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| شمارهٔ موبایل | ۲۱۰ | یک شماره برای هر ورود، با ردیف `users` | مصنوعی با الگوی `+989` و ۹ رقم | بله | پیش از پنجره، با ورود اول |
| دستگاه signal-keys | یکی برای هر شماره | دستگاه همان نشست آماده‌سازی، با ۱ کلید یک‌بارمصرف | `POST /keys` در آماده‌سازی | بله | پیش از پنجره |
| `otpCode` | یک مقدار برای کل اجرا | یک کد ثابت | خارج از مخزن، تحویل تیم QA | خیر | خارج از مخزن |

شمارهٔ شروع‌شده ۲۱۰ است: ۳۰ تا در ramp خطی و ۱۸۰ تا در steady. هر شماره یک ورود در پنجره دارد. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر ورود یک کار یک‌باره است و تکرار نمی‌شود. نرخ ورود از زمان پاسخ جداست. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار همزمان ناتمام |
| Arrival rate | ۱ کار در ثانیه در steady state |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ کار در ثانیه |
| Steady state | ۳ دقیقه روی نرخ ۱ کار در ثانیه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۲ ثانیه، ثابت، بین send و verify. خارج از Latency و کوتاه‌تر از TTL برابر ۱۲۰ ثانیه. منبع: D-106 |
| Data mix | not applicable — یک کلاس ورود مجدد، هر کاربر با یک دستگاه |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

TTL سند در develop برابر ۱۲۰ ثانیه است. SOURCE: config.develop.yaml | version: unversioned | auth.otp_expire_seconds. این مقدار آستانهٔ قبولی تأخیر نیست.

## 10. Expected Behavior

### رفتار مستند محصول

ارسال برای شمارهٔ بدون OTP فعال ۲۰۰ و `data` خالی برمی‌گرداند. وجود قبلی کاربر در این ارسال فرقی نمی‌کند. تأیید برای کاربر موجود، که از روی شماره روی Replica پیدا می‌شود، پیش از صدور توکن `DeleteUser` را صدا می‌زند. `NOT_FOUND` به‌معنی بدون دستگاه است. هر خطای دیگر این RPC، پیش از تغییر محلی، ۴۰۰ است. بعد از آن نشست‌های محلی پاک می‌شوند، `users.updated_at` عوض می‌شود، و ۲۰۰ با `accessToken` و `refreshToken` برمی‌گردد. کاربر تازه در این سناریو ساخته نمی‌شود و `user.created` منتشر نمی‌شود. `user.logged_out` منتشر می‌شود. `user.sessions.logout_requested` فقط وقتی فهرست دستگاه برگشتی خالی نباشد منتشر می‌شود. شکست انتشار، پاسخ HTTP را ناموفق نمی‌کند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2 و §4.3؛ SOURCE: Kafka topics — user-auth-service | version: unversioned | §2 و §3 و رفتار publish

### شرط قبولی این تست

ورود ناموفق است اگر send یا verify وضعیت غیر از ۲۰۰ بدهد، timeout شود، اتصال پیش از پاسخ قطع شود، یا بدنهٔ verify یکی از دو توکن را نداشته باشد. timeout از خطای HTTP جدا برچسب می‌خورد و هر دو در صورت Error rate هستند. ۴۰۰ ناشی از `DeleteUser` هم ناموفق است. تحویل Kafka و دیده شدن حذف دستگاه، جدا از این پاسخ HTTP، شرط قبولی نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ورودهای کامل موفق در ثانیه. صورت: ورودهایی که هر دو گام نشانهٔ موفقیت را دارند. مخرج: طول پنجره | steady state |
| Latency | زمان از آغاز send تا پاسخ verify، بدون Think time بین دو گام. این زمان انتظار `DeleteUser` را هم دارد. p50، p95، p99، و max | steady state |
| Error rate | ورودهای ناموفق تقسیم بر ورودهای شروع‌شده. send ناموفق، verify را در همان ورود اجرا نمی‌کند | steady state |
| Saturation | نشست client backend روی Primary و connected_clients روی Redis، هم برای user-auth و هم برای signal-keys، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: user-auth primary client backends <= 16 و redis connected_clients <= 160، و signal-keys primary client backends <= 16 و redis connected_clients <= 40 | پنجره: steady state | منبع: D-106
- صحت زیر بار: not applicable — اثر قابل‌سنجش این سناریو همان نشانهٔ موفقیت HTTP است و در Error rate شمرده می‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس، و ثبت دستگاه در آماده‌سازی | داخل اندازه‌گیری برای send و verify. ثبت دستگاه خارج از پنجره است |
| Redis کاربر | نگهداری OTP | داخل اندازه‌گیری |
| PostgreSQL Replica کاربر | پیدا کردن کاربر موجود | داخل اندازه‌گیری |
| PostgreSQL Primary کاربر | پاک کردن نشست قبلی و ساخت نشست تازه | داخل اندازه‌گیری |
| signal-keys-service | `DeleteUser` همگام، پیش از صدور توکن | داخل اندازه‌گیری — کندی‌اش داخل Latency همین verify است. سقف خود این RPC سؤال `PT.SKS.DEV.LOAD.004` است |
| Kafka | `user.logged_out` و، اگر فهرستی برگشته باشد، `user.sessions.logout_requested` | حاضر و خارج از نتیجه‌گیری — شکست انتشار HTTP را ناموفق نمی‌کند و این سناریو آن را نمی‌خواند |

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.3؛ SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §5.2؛ SOURCE: Kafka topics — user-auth-service | version: unversioned | رفتار publish

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربر، نشست تازه، و دستگاه پاک‌شده | از API این فاز کاربر حذف نمی‌شود. دستگاه را خود verify از signal-keys برداشته است. اجرای بعدی شمارهٔ تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند. تکرار همان شماره در اجرای بعدی باز هم کاربر موجود است |

## 15. Implementation Notes

- هر شماره فقط مال یک ورود پنجره است. شماره بین ورودها مشترک نیست.
- اگر پیش از پنجره کلید OTP هنوز باشد، send کلاس `remainSecond` می‌شود و این سناریو آن کلاس را نمی‌خواهد.
- اگر Replica کاربر را هنوز نبیند، verify ممکن است شاخهٔ کاربر تازه را برود. `check-user` با `exists: true` این را قبل از پنجره می‌بندد. این probe داخل Latency نیست.
- ثبت دستگاه با Bearer نشست آماده‌سازی است. کلاینت هدر `X-Device-ID` را خودش نمی‌گذارد. `Q.UAS.001`
- verify این مسیر idempotent نیست. OTP بعد از موفقیت پاک می‌شود و تکرار همان کد ۴۰۰ است، مگر کنارگذر کد ثابت وقتی حالت تصادفی روشن است. این سناریو آن تکرار را اجرا نمی‌کند.
- ترتیب کلاینت همان جریان A در FLOWS است: send سپس verify. گام‌های داخل سرویس برای کاربر موجود از REST §4.3 می‌آید، از جمله `DeleteUser`. نمودار FLOWS این صدازدن را نکشیده و به‌جایش جدول محلی `user_devices` را نشان داده است.
- Think time خارج از Latency است.
- اسکریپت هنوز ساخته نشده است. `D-101` باز است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-11-08 | Q.UAS.002 | ثبت اولیه. ورود مجدد کاربر موجود، جدا از ورود اول. وضعیت `ready` با پیش‌فرض D-106 |
| 2026-11-08 | Q.UAS.004 | ترتیب کلاینت با FLOWS یکی است. شاخهٔ سرور روی REST ماند |
