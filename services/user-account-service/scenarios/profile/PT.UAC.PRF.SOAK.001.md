# جایگزینی طولانی نام نمایشی

## 1. Scenario ID

`PT.UAC.PRF.SOAK.001`

## 2. Scenario Name

جایگزینی طولانی نام نمایشی یک کاربر

## 3. Business Objective

آیا جایگزینی پیوستهٔ نام، در پنجره‌ای بلندتر از بار هدف، همان `OK` را نگه می‌دارد؟ ردیف کاربر ضرب نمی‌شود. سؤال این سناریو رشد جدول نیست. سؤال ماندن اتصال Primary و Replica و کار ناهمگام کش زیر نوشتن تکراری است.

## 4. Description

ده کاربر هر کدام روی ردیف خودشان حلقه می‌زنند. هر تکرار نام تازه می‌فرستد. بین دو تغییر پنج ثانیه فاصله است. اولین فراخوان ردیف را می‌سازد و بقیه همان ردیف را جایگزین می‌کنند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است.
- PostgreSQL Primary، PostgreSQL Replica و Redis پاسخ می‌دهند.
- کاربر مجازی از ورود موبایل ساخته شده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر یک نشست موبایل ساخته می‌شود.
2. اجرای بار: همان کاربر `UpdateDisplayName` را با نام تازه تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/UpdateDisplayName` | gRPC | نام مجاز و تازه | `OK` و پاسخ خالی | SOURCE: user_account_external.proto \| version: unversioned \| UpdateDisplayName |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۱۰ | یک ردیف که جایگزین می‌شود، نه ردیف تازه در هر تکرار | ورود موبایل | بله | پیش از پنجره |
| `displayName` | یکی در هر RPC | ۲ تا ۶۴ نویسه | مصنوعی | بله | داخل تست |

SOURCE: User Account Service — Architecture Document \| version: unversioned | §17

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۱۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱۰ کاربر |
| Steady state | ۱۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۵ ثانیه، ثابت، بین دو نوشتن یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

جایگزینی همان upsert روی کلید اصلی است و `created_at` اصلی می‌ماند. سند job پاکسازی ردیف پروفایل ندارد. کش در هر ذخیره ناهمگام پاک می‌شود. TTL پیش‌فرض کش ۳۰ روز است و این RPC مقدار کش را برنمی‌گرداند.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §17 و §18

### شرط قبولی این تست

تغییر نام ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. شمار ردیف شرط قبولی نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تغییر نام‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC تا `OK`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | تغییرهای ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی Primary و Replica، و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 1 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 و replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: not applicable — پاسخ خالی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Primary | جایگزینی تکراری یک ردیف | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن پیش از نوشتن | داخل اندازه‌گیری |
| Redis | `DEL` ناهمگام در هر ذخیره | داخل اندازه‌گیری اشباع — خارج از Latency |
| Kafka | انتشار ناهمگام | حاضر و خارج از نتیجه‌گیری |
| job پاکسازی | در سند این جدول نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_profiles` | طبق سند می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- رشد ردیف آستانه ندارد، چون کلید اصلی کاربر است و تکرار ردیف تازه نمی‌سازد.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
