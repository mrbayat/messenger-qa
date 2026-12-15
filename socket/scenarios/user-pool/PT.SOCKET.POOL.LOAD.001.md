# ساخت و افزایش استخر کاربر با ورود کامل

## 1. Scenario ID

`PT.SOCKET.POOL.LOAD.001`

## 2. Scenario Name

ساخت یا افزایش استخر کاربر واقعی آمادهٔ اتصال سوکت با جریان کامل ورود موبایل، زیر نرخ ثابت

## 3. Business Objective

آیا کاربر تازه، زیر نرخ ورود ثابت، کل مسیر لازم برای وصل شدن به سوکت را طی می‌کند: ورود OTP، ثبت کلید Signal دستگاه، ذخیرهٔ توکن پوش و تعیین نام نمایشی؟ این مسیر همان چیزی است که هر کاربر واقعی پیش از اولین اتصال سوکت طی می‌کند. اگر یکی از این گام‌ها کند یا ناموفق شود، کاربر به سوکت نمی‌رسد. خروجی این سناریو استخر کاربری است که تست‌های سوکت بدون ورود دوباره از آن استفاده می‌کنند. `D-112`

## 4. Description

بازیگر کلاینت موبایل است و از gateway به چهار سرویس می‌رسد. واحد کار یک **کاربر آماده** است: پنج گام زیر، به همین ترتیب، برای یک شمارهٔ تازه. کاربری آماده است که هر پنج گام نشانهٔ موفقیت داشته باشند. فقط کاربر آماده در فایل استخر ذخیره می‌شود.

1. `otp/send` برای شمارهٔ تازه
2. `otp/verify` با کد ثابت qa، که `accessToken` و `refreshToken` و `deviceId` می‌دهد
3. ثبت دستگاه و کلید Signal با همان access
4. ذخیرهٔ توکن پوش با همان access
5. تعیین نام نمایشی با همان access

اجرا تعداد کار مشخص دارد، نه پنجرهٔ زمانی: `COUNT = هدف − اندازهٔ فعلی استخر`. اگر استخر ۱۰۰۰ کاربر دارد و هدف ۱۵۰۰ است، فقط ۵۰۰ کاربر تازه ساخته می‌شود. کاربرهای قبلی در این اجرا هیچ درخواستی نمی‌گیرند.

## 5. Preconditions

- محیط اجرا `qa` است. `D-102`
- کد OTP ثابت qa در env سرویس user-auth است و در مخزن نیست. `D-104`
- gateway مسیرهای HTTP ورود و ثبت کلید را می‌دهد و gRPC اعلان و حساب را با Bearer می‌پذیرد. `D-109` و `D-110`
- شمارهٔ هیچ کاربر این اجرا در `users` نیست. شماره از `SOCKET_POOL_PHONE_BASE + index` است و `index` از `nextIndex` فایل استخر شروع می‌شود. این بازه با `PHONE_BASE` سناریوهای دیگر هم‌پوشانی ندارد. `D-112`
- 2FA برای این شماره‌ها فعال نیست، پس verify مستقیم توکن می‌دهد.
- سناریوی دیگری هم‌زمان روی بازهٔ شمارهٔ استخر ورود نمی‌زند.

## 6. Test Flow

1. آماده‌سازی، بیرون از اجرای k6: `k6/pool.py plan-grow` از فایل استخر `START = nextIndex` و `COUNT = هدف − اندازهٔ استخر` را حساب می‌کند. اگر `COUNT` صفر باشد، k6 اجرا نمی‌شود.
2. اجرای بار: کار شمارهٔ `i` (از ۰ تا `COUNT − 1`) با نرخ ورود ثابت شروع می‌شود و کاربر `START + i` را می‌سازد:
   1. `otp/send` برای شمارهٔ همان کاربر.
   2. Think time.
   3. `otp/verify` با همان شماره و کد ثابت.
   4. `POST /api/signal/v1/keys` با `Authorization: Bearer <accessToken>`.
   5. `SavePushToken` با metadata `authorization: Bearer <accessToken>`.
   6. `UpdateDisplayName` با همان metadata.
   اگر گامی شکست بخورد، گام‌های بعدی همان کاربر اجرا نمی‌شوند.
3. مشاهدهٔ نشانهٔ موفقیت: کاربر آماده یک خط رکورد روی خروجی console k6 می‌نویسد.
4. پس از k6، بیرون از اندازه‌گیری: `k6/pool.py merge` رکوردها را در فایل استخر ادغام می‌کند و `nextIndex` را به `START + COUNT` می‌برد. ادغام حتی وقتی k6 رد شده یا قطع شده انجام می‌شود تا کاربر ساخته‌شده گم نشود.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از gateway | `POST /api/auth/v1/otp/send` | HTTP | شمارهٔ تازه | HTTP ۲۰۰. `remainSecond` هم پذیرفته است، چون کد qa ثابت است | SOURCE: user-auth-service — REST API \| version: unversioned \| §4، `POST /api/auth/v1/otp/send` |
| 2 | کلاینت موبایل از gateway | `POST /api/auth/v1/otp/verify` | HTTP | همان شماره و کد ثابت | HTTP ۲۰۰، `accessToken` و `refreshToken` در `data`، و claimهای `userId` و `deviceId` در access | SOURCE: user-auth-service — REST API \| version: unversioned \| §4، `POST /api/auth/v1/otp/verify` |
| 3 | کلاینت موبایل از gateway | `POST /api/signal/v1/keys` | HTTP | دستگاه تازه، `os` برابر `MOBILE_OS`، ۱۰۰ کلید یک‌بارمصرف | HTTP ۲۰۰ با بدنهٔ خالی | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §8 |
| 4 | کلاینت موبایل از gateway | `notification.v1.UserDeviceService/SavePushToken` | gRPC | توکن ۶۴ نویسه‌ای یکتا، `platform` برابر `ANDROID` | وضعیت `OK` | SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §15 و §21؛ D-109 |
| 5 | کلاینت موبایل از gateway | `user_account.external.UserAccountExternalService/UpdateDisplayName` | gRPC | نام یکتای `qa-sock-<index>` | وضعیت `OK` | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §14؛ D-110 |

نشانهٔ موفقیت واحد کار، موفقیت هر پنج گام است.

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| شمارهٔ موبایل | `COUNT` | یک شماره برای هر کاربر، بدون ردیف `users` | `+989` و ۹ رقم: `SOCKET_POOL_PHONE_BASE + index` | بله | داخل تست |
| `otpCode` | یکی برای کل اجرا | ثابت | خارج از مخزن | خیر | خارج از مخزن |
| بدنهٔ ثبت کلید | یکی برای هر کاربر | `registrationId` از `index`، کلید امضاشده با شناسهٔ `KEY_ID_BASE`، ۱۰۰ کلید یک‌بارمصرف از `KEY_ID_BASE + 1`. کلیدها تصادفی و مصنوعی‌اند. `Q.SOCKET.002` | `k6/lib/signal/keys.js` | بدنه بله؛ شناسهٔ کلید بین دستگاه‌ها یکی است و برخوردی ندارد، چون یکتایی برای هر دستگاه است | داخل تست |
| توکن پوش | یکی برای هر کاربر | ۶۴ نویسه از `[A-Za-z0-9]`، قطعی از `index` | `k6/lib/socket/pool-record.js` | بله | داخل تست |
| نام نمایشی | یکی برای هر کاربر | `SOCKET_POOL_NAME_PREFIX` و `index`، بین ۲ تا ۶۴ نویسه | همان فایل | بله | داخل تست |
| فایل استخر | یکی | رکورد هر کاربر آماده | `socket-pool/users.json` | — | خروجی این سناریو |

تعداد کلید یک‌بارمصرف ۱۰۰ است، زیر سقف ۱۵۰ سند. تست سوکت از همین کلیدها برای ساخت نشست بین دو کاربر مصرف می‌کند. `D-112`

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open — هر کاربر یک‌بار ساخته می‌شود و تکرار نمی‌شود. نرخ ورود از زمان پاسخ جداست. منبع: D-112 |
| Virtual users / concurrency | سقف ۵۰ کار همزمان ناتمام. منبع: D-112 |
| Arrival rate | ۵ کاربر در ثانیه، یعنی حدود ۲۵ درخواست HTTP و gRPC در ثانیه. منبع: D-112 |
| Ramp-up | ۳۰ ثانیه، خطی، از ۰ تا ۵ کاربر در ثانیه. اگر `COUNT` کمتر از ۱۵۰ باشد ramp حذف می‌شود و از همان نرخ شروع می‌شود. منبع: D-112 |
| Steady state | تا شروع شدن همهٔ `COUNT` کار. مدت از `COUNT` حساب می‌شود؛ برای ۵۰۰ کاربر حدود ۱۰۰ ثانیه است و برای ۱۰۰۰ کاربر حدود ۳ دقیقه و ۲۰ ثانیه |
| Ramp-down | not applicable — اجرا با تمام شدن کارها تمام می‌شود |
| Think time | ۲ ثانیه بین send و verify، خارج از Latency و کوتاه‌تر از TTL برابر ۱۲۰ ثانیهٔ OTP. منبع: D-106، استثنای `PT.UAS.OTP.LOAD.001` |
| Data mix | not applicable — یک کلاس کاربر تازه |
| Stop condition | اگر نرخ کاربر ناموفق، بعد از ۶۰ ثانیهٔ اول، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در ثانیه هم اجرا را قطع می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

ارسال اول برای شمارهٔ بدون OTP فعال ۲۰۰ می‌دهد. verify برای شمارهٔ بدون کاربر، کاربر را می‌سازد و جفت توکن برمی‌گرداند. ثبت دستگاه تازه ۲۰۰ با بدنهٔ خالی است و امضای کلید را بررسی نمی‌کند. `SavePushToken` و `UpdateDisplayName` در موفقیت `OK` با پاسخ خالی می‌دهند.

SOURCE: user-auth-service — REST API | version: unversioned | §4؛ SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §8؛ SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §21؛ SOURCE: User Account Service — Architecture Document | version: unversioned | §14

### شرط قبولی این تست

کاربر ناموفق است اگر یکی از پنج گام نشانهٔ موفقیت خودش را نداشته باشد، timeout شود، یا اتصال پیش از پاسخ قطع شود. شکست با نام همان گام (`otp`، `keys`، `push`، `name`) برچسب می‌خورد و timeout جدا شمرده می‌شود. access که claim `userId` یا `deviceId` ندارد خطای صحت است و جدا از نرخ خطا اجرا را رد می‌کند. کاربر ناموفق در استخر نمی‌آید و شاخص او دوباره استفاده نمی‌شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | کاربر آمادهٔ ساخته‌شده. صورت: کاربرهایی که هر پنج گام موفق دارند (`pool_ok`). گزارش با تعداد، چون اجرا پنجرهٔ زمانی ندارد | کل اجرا |
| Latency | برای هر گام جدا: `otp` جمع send و verify بدون Think time، و `keys`، `push`، `name` هر کدام زمان همان درخواست (`pool_step_latency{step}`). جمع چهار گام هم گزارش می‌شود (`pool_flow_latency`). p50، p95، p99، max | کل اجرا |
| Error rate | کاربر ناموفق تقسیم بر کاربر شروع‌شده (`pool_failed`) | کل اجرا |
| Saturation | not applicable — این سناریو آماده‌سازی تست سوکت است. اشباع هر چهار سرویس در سناریوهای خودشان سنجیده شده است | — |

همهٔ کارها، شامل ramp، شمرده می‌شوند. هر کاربر استخر باید ساخته شود و ramp در اینجا بخش جداگانهٔ سؤال نیست.

## 12. Success Criteria

- Throughput: کاربر آمادهٔ ساخته‌شده برابر `COUNT` | پنجره: کل اجرا | منبع: D-112. کمبود را `k6/pool.sh` گزارش می‌کند و با کد ۳ تمام می‌شود
- Latency p95 گام `otp`: < 1500 ms | پنجره: کل اجرا | منبع: D-106، استثنای `PT.UAS.OTP.LOAD.001`
- Latency p99 گام `otp`: < 3000 ms | پنجره: کل اجرا | منبع: D-106، استثنای `PT.UAS.OTP.LOAD.001`
- Latency p95 و p99 گام `keys`: < 1000 ms و < 2000 ms | پنجره: کل اجرا | منبع: D-106، `PT.SKS.REG.LOAD.001`
- Latency p95 و p99 گام `push`: < 1000 ms و < 2000 ms | پنجره: کل اجرا | منبع: D-106، `PT.MNS.TOK.LOAD.001`
- Latency p95 و p99 گام `name`: < 1000 ms و < 2000 ms | پنجره: کل اجرا | منبع: D-106، `PT.UAC.PRF.LOAD.005`
- Latency جمع چهار گام: گزارش بدون آستانه. منبع آستانهٔ جمع وجود ندارد
- Error rate: < 1% | پنجره: کل اجرا | منبع: D-106
- Saturation: not applicable
- صحت زیر بار: هیچ access بدون `userId` و `deviceId` نیست (`correctness_failed` برابر ۰)

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| gateway | ورود HTTP و gRPC و ساختن `X-User-ID` | داخل اندازه‌گیری |
| user-auth-service | گام ۱ و ۲ | داخل اندازه‌گیری |
| signal-keys-service | گام ۳ | داخل اندازه‌گیری |
| messenger-notification-service | گام ۴ | داخل اندازه‌گیری |
| user-account-service | گام ۵ | داخل اندازه‌گیری |
| Kafka و تحویل پیامک و رویداد | پس از پاسخ | حاضر و خارج از نتیجه‌گیری |
| سرویس سوکت | مصرف‌کنندهٔ استخر | حذف شده — این سناریو سوکت را صدا نمی‌زند |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربر، دستگاه، توکن پوش و نام | پاک نمی‌شوند. خودِ استخرند و برای تست سوکت نگه داشته می‌شوند | — |
| کاربر ناموفق | پاک نمی‌شود. شاخص او مصرف‌شده است و دوباره ساخته نمی‌شود | گزارش شود؛ نتیجه را باطل نمی‌کند |
| فایل console اجرا | پس از ادغام موفق پاک می‌شود، چون توکن زنده دارد | اگر ادغام شکست بخورد فایل با مجوز `600` برای ادغام دستی می‌ماند |

## 15. Implementation Notes

- فقط با `k6/pool.sh grow <هدف>` اجرا می‌شود. `k6/run.sh` این شناسه را نمی‌زند، چون `START` و `COUNT` را حساب نمی‌کند و ادغام را انجام نمی‌دهد.
- k6 فایل نمی‌نویسد. هر کاربر آماده یک خط `SOCKET_POOL_RECORD:<base64url JSON>` روی console می‌نویسد. k6 با `--console-output` اجرا می‌شود و `k6/pool.py merge` همین خط‌ها را می‌خواند.
- executor نرخ ثابت k6 ممکن است چند کار بیش از `COUNT` شروع کند. کار با شمارهٔ `>= COUNT` بی‌درخواست برمی‌گردد و شمرده نمی‌شود.
- هر کاربر مجازی فقط شمارهٔ خودش را می‌زند. هیچ دادهٔ مشترکی بین کارها نوشته نمی‌شود.
- Think time خارج از Latency است.
- مسیر proto در `k6/lib/clients/grpc.js` از جای همان فایل حساب می‌شود، تا اسکریپت با عمق دیگر پوشه هم کار کند.
- اسکریپت: [`socket/scripts/user-pool/PT.SOCKET.POOL.LOAD.001.js`](../../scripts/user-pool/PT.SOCKET.POOL.LOAD.001.js). رفتار: [`k6/lib/socket/onboarding.js`](../../../k6/lib/socket/onboarding.js). `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-12-15 | D-112 | ثبت اولیه و اسکریپت k6 |
