# پایداری فعال‌سازی و به‌روزرسانی تأیید دومرحله‌ای

## 1. Scenario ID

`PT.UAS.2FA.LOAD.001`

## 2. Scenario Name

پایداری فعال‌سازی و به‌روزرسانی PIN و ایمیل بازیابی (`POST /api/auth/v1/two-step/enable`) زیر بار هدف

## 3. Business Objective

آیا هش کردن CPU-bound رمز شش‌رقمی (PIN) و ذخیرهٔ تنظیمات تأیید دومرحله‌ای روی PostgreSQL Primary زیر بار هدف با تأخیر پایین و بدون خطا انجام می‌شود؟

## 4. Description

بیست کاربر مجازی با نشست موبایل واقعی در حلقهٔ closed هر تکرار درخواست `POST /api/auth/v1/two-step/enable` را با یک `recoveryEmail` معتبر تازه و `pinCode` شش‌رقمی ارسال می‌کنند. این اندپوینت در تکرار اول 2FA را فعال و در تکرارهای بعدی PIN و ایمیل بازیابی را به‌روزرسانی می‌کند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- هر کاربر مجازی نشست واقعی موبایل از مسیر `D-104` دارد و `Authorization: Bearer <accessToken>` می‌فرستد.
- PostgreSQL Primary در دسترس است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل واقعی ساخته می‌شود.
2. اجرای بار: هر کاربر در حلقهٔ closed درخواست `POST /api/auth/v1/two-step/enable` را با `{ recoveryEmail, pinCode }` می‌فرستد.
3. مشاهده: پاسخ HTTP `200`، `data.twoStepEnabled === true` و `data.recoveryEmail` برابر ایمیل نرمال‌شده (حروف کوچک) است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | موبایل از gateway | `POST /api/auth/v1/two-step/enable` | HTTP | `{ recoveryEmail, pinCode }` معتبر | HTTP `200`، `data.twoStepEnabled === true` و تطابق `data.recoveryEmail` | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/two-step/enable` |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر موبایل | ۲۰ | ۲۰ نشست فعال | ورود موبایل (`D-104`) | بله | پیش از پنجره |
| `recoveryEmail` | یکی در هر تکرار | ایمیل معتبر یکتا با دامنهٔ `EMAIL_DOMAIN` | مصنوعی | بله | داخل تست |
| `pinCode` | یکی در هر تکرار | کد شش‌رقمی از `UAS_TWO_STEP_PIN` (پیش‌فرض `482913`) | env | خیر | داخل تست |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed (`P-LOOP`) — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند و تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable |
| Think time | ۱ ثانیه، ثابت، خارج از Latency. منبع: D-106 |
| Data mix | not applicable |
| Stop condition | نرخ خطا ۱۰٪ در بازهٔ پیوستهٔ ۶۰ ثانیه از steady state یا رسیدن جمع درخواست‌های HTTP و gRPC به ۵۰۰ در ثانیه. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

`POST /api/auth/v1/two-step/enable` ایمیل بازیابی را نرمال (trim و lowercase) می‌کند، `pinCode` شش‌رقمی را هش می‌کند، روی Primary ذخیره می‌کند و پاسخ `200 OK` با `twoStepEnabled: true` و `recoveryEmail` نرمال‌شده برمی‌گرداند (PIN هرگز برگردانده نمی‌شود).

SOURCE: User Auth Service — REST API Reference | `POST /api/auth/v1/two-step/enable`

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت HTTP غیر از `200` باشد، timeout شود، اتصال قطع شود، یا `data.twoStepEnabled !== true` یا `data.recoveryEmail !== recoveryEmail.toLowerCase()` باشد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد درخواست‌های موفق `two-step/enable` در ثانیه | steady state |
| Latency | زمان هر درخواست HTTP بدون Think time. p50، p95، p99 و max | steady state |
| Error rate | درخواست‌های ناموفق تقسیم بر کل تلاش‌ها | steady state |
| Saturation | `uas_primary`، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: `uas_primary <= 16` | پنجره: steady state | منبع: D-106
- صحت زیر بار: تمام پاسخ‌های `200` دارای `data.twoStepEnabled === true` و `data.recoveryEmail` مطابق مقدار نرمال‌شده هستند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-auth-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | اعتبارسنجی توکن و تزریق `X-User-ID` | داخل اندازه‌گیری |
| PostgreSQL Primary | ذخیرهٔ تنظیمات 2FA | داخل اندازه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| کاربران ساخته‌شده در آماده‌سازی | پاک‌سازی جدا ندارد؛ اجرای بعدی `PHONE_BASE` را جلو می‌برد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- هر تکرار یک `recoveryEmail` تازه می‌سازد تا به‌روزرسانی واقعی روی Primary انجام شود.
- Think time برابر ۱ ثانیه خارج از Latency اندازه‌گیری می‌شود.
- اسکریپت: `services/user-auth-service/scripts/two-step/PT.UAS.2FA.LOAD.001.js`. عددهای اجرا از env می‌آیند (`D-101`).

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۲-۰۱ | D-106 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
