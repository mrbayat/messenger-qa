# پایداری خروج کامل موبایل

## 1. Scenario ID

`PT.UAS.MLO.LOAD.001`

## 2. Scenario Name

پایداری خروج کامل موبایل (`POST /api/auth/v1/logout`) زیر بار هدف

## 3. Business Objective

آیا خروج کامل کاربر از اپ موبایل، شامل حذف همگام دستگاه‌ها در `signal-keys-service` (`DeleteUser`) و باطل کردن نشست‌های refresh روی Primary، زیر بار هدف با تأخیر قابل قبول و بدون خطا انجام می‌شود؟

## 4. Description

هر کار یک کاربر موبایل مستقل است که پیش از پنجرهٔ اندازه‌گیری نشست واقعی موبایل گرفته و یک دستگاه موبایل با ۱۰ کلید یک‌بارمصرف در `signal-keys` ثبت کرده است. در پنجرهٔ اندازه‌گیری، `POST /api/auth/v1/logout` با `Authorization: Bearer <accessToken>` و بدنهٔ خالی ارسال می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- نشست موبایل از ورود واقعی `D-104` ساخته شده و دستگاه موبایل در `signal-keys` با `PREP_OPK_COUNT=10` ثبت شده است.
- PostgreSQL Primary (`user-auth` و `signal-keys`) و Redis (`signal-keys`) در دسترس هستند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کار از جمعیت ۲۱۰، یک کاربر موبایل وارد می‌شود و دستگاه موبایل او در `signal-keys` ثبت می‌شود.
2. اجرای بار: `POST /api/auth/v1/logout` با `Authorization: Bearer <accessToken>` و بدنهٔ خالی صدا زده می‌شود.
3. مشاهده: پاسخ HTTP `200` و `data` خالی (`{}`) است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | موبایل از gateway | `POST /api/auth/v1/logout` | HTTP | نشست موبایل با دستگاه ثبت‌شده | HTTP `200` و `data` خالی (`{}`) | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/logout` |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل با دستگاه ثبت‌شده | ۲۱۰ | ۲۱۰ کاربر متمایز | ورود موبایل (`D-104`) + ثبت دستگاه | بله | پیش از پنجره |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open (`P-ONCE`) — هر کاربر یک‌بار خروج کامل می‌زند. منبع: D-106 |
| Virtual users / concurrency | سقف ۲۰ کار ناتمام (`MAX_INFLIGHT=20`) |
| Arrival rate | نرخ steady برابر ۱ کار در ثانیه |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱ در ثانیه |
| Steady state | ۳ دقیقه |
| Ramp-down | not applicable |
| Think time | not applicable |
| Data mix | not applicable — همهٔ کارها خروج کامل موبایل هستند |
| Stop condition | نرخ خطا ۱۰٪ در بازهٔ پیوستهٔ ۶۰ ثانیه از steady state یا رسیدن جمع درخواست‌های HTTP و gRPC به ۵۰۰ در ثانیه. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

`POST /api/auth/v1/logout` به‌صورت همگام `DeleteUser` را روی `signal-keys-service` صدا می‌زند، نشست‌های refresh کاربر را روی Primary باطل می‌کند و پاسخ `200 OK` با `data: {}` برمی‌گرداند.

SOURCE: User Auth Service — REST API Reference | `POST /api/auth/v1/logout`

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت HTTP غیر از `200` باشد، timeout شود، اتصال قطع شود، یا `data` خالی نباشد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خروج‌های کامل موفق در ثانیه | steady state |
| Latency | زمان درخواست HTTP شامل `DeleteUser` همگام. p50، p95، p99 و max | steady state |
| Error rate | خروج‌های ناموفق تقسیم بر کل تلاش‌ها | steady state |
| Saturation | `uas_primary`، `sks_primary` و `sks_redis`، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: `uas_primary <= 16`، `sks_primary <= 16` و `sks_redis <= 40` | پنجره: steady state | منبع: D-106
- صحت زیر بار: تمام پاسخ‌های `200` دارای `data` خالی هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | اعتبارسنجی توکن و تزریق `X-User-ID` | داخل اندازه‌گیری |
| signal-keys-service | حذف همگام دستگاه‌ها (`DeleteUser`) | داخل اندازه‌گیری |
| PostgreSQL Primary (`user-auth` و `signal-keys`) | باطل‌سازی نشست‌ها و حذف دستگاه | داخل اندازه‌گیری |
| Redis (`signal-keys`) | پاک‌سازی کش دستگاه‌ها | داخل اندازه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربران ساخته‌شده در آماده‌سازی | پاک‌سازی جدا ندارد؛ اجرای بعدی `PHONE_BASE` را جلو می‌برد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- جمعیت ۲۱۰ کار از پیش آماده می‌شود (`PREP_OPK_COUNT=10`).
- اسکریپت: `services/user-auth-service/scripts/mobile-logout/PT.UAS.MLO.LOAD.001.js`. عددهای اجرا از env می‌آیند (`D-101`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
