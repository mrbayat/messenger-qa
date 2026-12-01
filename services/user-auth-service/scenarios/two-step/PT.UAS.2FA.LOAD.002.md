# پایداری غیرفعال‌سازی تأیید دومرحله‌ای

## 1. Scenario ID

`PT.UAS.2FA.LOAD.002`

## 2. Scenario Name

پایداری غیرفعال‌سازی تأیید دومرحله‌ای (`POST /api/auth/v1/two-step/disable`) زیر بار هدف

## 3. Business Objective

آیا بررسی CPU-bound رمز فعلی (PIN) و غیرفعال کردن تأیید دومرحله‌ای روی PostgreSQL Primary زیر بار هدف با تأخیر پایین و بدون خطا انجام می‌شود؟

## 4. Description

هر کار یک کاربر موبایل مستقل است که پیش از پنجرهٔ اندازه‌گیری نشست واقعی موبایل گرفته و `POST /api/auth/v1/two-step/enable` با یک `pinCode` مشخص روی آن اجرا شده است. در پنجرهٔ اندازه‌گیری، `POST /api/auth/v1/two-step/disable` با همان `pinCode` ارسال می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- برای هر کار از جمعیت ۲۱۰، نشست موبایل (`D-104`) ساخته شده و 2FA پیش از پنجره فعال شده است.
- PostgreSQL Primary در دسترس است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کار، کاربر موبایل وارد می‌شود و `POST /api/auth/v1/two-step/enable` با `UAS_TWO_STEP_PIN` روی آن اجرا می‌شود.
2. اجرای بار: `POST /api/auth/v1/two-step/disable` با `Authorization: Bearer <accessToken>` و `{ pinCode }` صدا زده می‌شود.
3. مشاهده: پاسخ HTTP `200` و `data.twoStepEnabled === false` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | موبایل از gateway | `POST /api/auth/v1/two-step/disable` | HTTP | کاربر دارای 2FA فعال با `pinCode` معتبر | HTTP `200` و `data.twoStepEnabled === false` | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/two-step/disable` |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل با 2FA فعال | ۲۱۰ | ۲۱۰ کاربر متمایز | ورود موبایل + `two-step/enable` | بله | پیش از پنجره |
| `pinCode` | یکی در هر کار | مقدار `UAS_TWO_STEP_PIN` (پیش‌فرض `482913`) | env | خیر | داخل تست |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | open (`P-ONCE`) — هر کاربر یک‌بار 2FA را غیرفعال می‌کند. منبع: D-106 |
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

`POST /api/auth/v1/two-step/disable` پس از بررسی `pinCode` فعلی، تأیید دومرحله‌ای را روی Primary غیرفعال می‌کند و پاسخ `200 OK` با `data.twoStepEnabled: false` برمی‌گرداند.

SOURCE: User Auth Service — REST API Reference | `POST /api/auth/v1/two-step/disable`

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت HTTP غیر از `200` باشد، timeout شود، اتصال قطع شود، یا `data.twoStepEnabled !== false` باشد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد درخواست‌های موفق `two-step/disable` در ثانیه | steady state |
| Latency | زمان هر درخواست HTTP. p50، p95، p99 و max | steady state |
| Error rate | درخواست‌های ناموفق تقسیم بر کل تلاش‌ها | steady state |
| Saturation | `uas_primary`، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 0.8 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: `uas_primary <= 16` | پنجره: steady state | منبع: D-106
- صحت زیر بار: تمام پاسخ‌های `200` دارای `data.twoStepEnabled === false` هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | اعتبارسنجی توکن و تزریق `X-User-ID` | داخل اندازه‌گیری |
| PostgreSQL Primary | غیرفعال‌سازی 2FA | داخل اندازه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربران ساخته‌شده در آماده‌سازی | پاک‌سازی جدا ندارد؛ اجرای بعدی `PHONE_BASE` را جلو می‌برد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- جمعیت ۲۱۰ کار از پیش با `two-step/enable` (`measured = false`) آماده می‌شود.
- اسکریپت: `services/user-auth-service/scripts/two-step/PT.UAS.2FA.LOAD.002.js`. عددهای اجرا از env می‌آیند (`D-101`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
