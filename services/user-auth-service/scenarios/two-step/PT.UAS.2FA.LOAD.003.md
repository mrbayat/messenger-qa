# پایداری تکمیل ورود موبایل با تأیید دومرحله‌ای

## 1. Scenario ID

`PT.UAS.2FA.LOAD.003`

## 2. Scenario Name

پایداری تکمیل ورود موبایل برای کاربر دارای 2FA (`POST /api/auth/v1/two-step/verify`) زیر بار هدف

## 3. Business Objective

آیا تکمیل ورود موبایل برای کاربر دارای تأیید دومرحله‌ای — شامل مصرف اتمیک `challengeToken` در Redis، بررسی CPU-bound PIN، حذف همگام دستگاه‌ها در `signal-keys` (`DeleteUser`) و صدور توکن‌های جدید روی Primary — زیر بار هدف با تأخیر قابل قبول و بدون خطا انجام می‌شود؟

## 4. Description

در فاز آماده‌سازی، برای هر کار از جمعیت ۲۱۰ یک کاربر موبایل ساخته می‌شود، دستگاه موبایل در `signal-keys` ثبت می‌شود (`PREP_OPK_COUNT=10`) و `two-step/enable` روی آن اجرا می‌شود. برای جلوگیری از انقضای TTL توکن `challengeToken`، در هر iteration بلافاصله پیش از درخواست اصلی، `otp/send` و `otp/verify` به‌صورت خارج از اندازه‌گیری (`measured = false`) اجرا می‌شوند تا `challengeToken` تازه دریافت شود. سپس فقط `POST /api/auth/v1/two-step/verify` (مسیر عمومی، بدون هدر `Authorization`) با `measured = true` اندازه‌گیری می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- برای هر کار از جمعیت ۲۱۰، نشست موبایل (`D-104`) ساخته شده، دستگاه موبایل در `signal-keys` با `PREP_OPK_COUNT=10` ثبت شده و 2FA فعال شده است.
- پس از `prepare` به اندازهٔ `OTP_EXPIRE_SECONDS` صبر می‌شود تا ارسال OTP تازه در iteration با `remainSecond` مواجه نشود.
- PostgreSQL Primary و Redis هر دو سرویس `user-auth` و `signal-keys` در دسترس هستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: ساخت کاربر موبایل، ثبت دستگاه موبایل در `signal-keys`، فعال‌سازی 2FA و انتظار برای تازه شدن OTP.
2. اجرای بار:
   - خارج از اندازه‌گیری (`measured = false`): فراخوانی `POST /api/auth/v1/otp/send` و `POST /api/auth/v1/otp/verify` برای دریافت `challengeToken` تازه (`status === "two_step_required"`).
   - داخل اندازه‌گیری (`measured = true`): فراخوانی `POST /api/auth/v1/two-step/verify` بدون هدر `Authorization` با `{ challengeToken, pinCode }`.
3. مشاهده: پاسخ HTTP `200` و وجود `data.accessToken` و `data.refreshToken` غیرخالی.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | موبایل از gateway (عمومی) | `POST /api/auth/v1/two-step/verify` | HTTP | `{ challengeToken, pinCode }` معتبر بدون `Authorization` | HTTP `200` و وجود `data.accessToken` و `data.refreshToken` | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/two-step/verify` |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل با دستگاه ثبت‌شده و 2FA فعال | ۲۱۰ | ۲۱۰ کاربر متمایز | ورود موبایل + ثبت دستگاه + `two-step/enable` | بله | پیش از پنجره |
| `challengeToken` | یکی در هر کار | توکن یک‌بارمصرف تازه | `otp/send` + `otp/verify` خارج از اندازه‌گیری | بله | داخل تست (خارج از اندازه‌گیری) |
| `pinCode` | یکی در هر کار | مقدار `UAS_TWO_STEP_PIN` (پیش‌فرض `482913`) | env | خیر | داخل تست |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open (`P-ONCE`) — هر کاربر یک‌بار ورود با 2FA را تکمیل می‌کند. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار ناتمام (`MAX_INFLIGHT=20`) |
| Arrival rate | نرخ steady برابر ۱ کار در ثانیه |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ در ثانیه |
| Steady state | ۳ دقیقه |
| Ramp-down | not applicable |
| Think time | not applicable |
| Data mix | not applicable |
| Stop condition | نرخ خطا ۱۰٪ در بازهٔ پیوستهٔ ۶۰ ثانیه از steady state یا رسیدن جمع درخواست‌های HTTP و gRPC به ۵۰۰ در ثانیه. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

`POST /api/auth/v1/two-step/verify` یک اندپوینت عمومی است که با `challengeToken` احراز هویت می‌شود؛ `challengeToken` را به‌صورت اتمیک در Redis مصرف می‌کند، `pinCode` را بررسی می‌کند، `DeleteUser` را همگام روی `signal-keys` صدا می‌زند، نشست‌های قبلی را باطل کرده و جفت `accessToken` و `refreshToken` تازه صادر می‌کند.

SOURCE: User Auth Service — REST API Reference | `POST /api/auth/v1/two-step/verify`

### شرط قبولی این تست

درخواست ناموفق است اگر دریافت `challengeToken` شکست بخورد، یا وضعیت HTTP پاسخ `two-step/verify` غیر از `200` باشد، timeout شود، اتصال قطع شود، یا `data.accessToken` / `data.refreshToken` غیرخالی نباشند.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تکمیل‌های موفق `two-step/verify` در ثانیه | steady state |
| Latency | فقط زمان `POST /api/auth/v1/two-step/verify` شامل `DeleteUser` همگام و بررسی PIN. p50، p95، p99 و max | steady state |
| Error rate | تلاش‌های ناموفق تقسیم بر کل تلاش‌ها | steady state |
| Saturation | `uas_primary`، `uas_redis`، `sks_primary` و `sks_redis`، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: `uas_primary <= 16`، `uas_redis <= 160`، `sks_primary <= 16` و `sks_redis <= 40` | پنجره: steady state | منبع: D-106
- صحت زیر بار: تمام پاسخ‌های `200` دارای `data.accessToken` و `data.refreshToken` غیرخالی هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | مسیریابی درخواست عمومی | داخل اندازه‌گیری |
| signal-keys-service | حذف همگام دستگاه‌ها (`DeleteUser`) | داخل اندازه‌گیری |
| PostgreSQL Primary (`user-auth` و `signal-keys`) | بررسی کاربر، باطل‌سازی و صدور نشست، حذف دستگاه | داخل اندازه‌گیری |
| Redis (`user-auth` و `signal-keys`) | مصرف اتمیک `challengeToken` و پاک‌سازی کش دستگاه‌ها | داخل اندازه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربران ساخته‌شده در آماده‌سازی | پاک‌سازی جدا ندارد؛ اجرای بعدی `PHONE_BASE` را جلو می‌برد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- `otp/send` و `otp/verify` با `measured = false` اجرا می‌شوند تا `wire_calls` و `work_latency` فقط متعلق به `two-step/verify` باشد و `challengeToken` منقضی نشود.
- درخواست `two-step/verify` بدون هدر `Authorization` ارسال می‌شود.
- اسکریپت: `services/user-auth-service/scripts/two-step/PT.UAS.2FA.LOAD.003.js`. عددهای اجرا از env می‌آیند (`D-101`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
