# پایداری جایگزینی پرچم اعلان

## 1. Scenario ID

`PT.UAC.NTF.LOAD.002`

## 2. Scenario Name

پایداری جایگزینی پرچم اعلان پوش زیر بار هدف

## 3. Business Objective

آیا کاربر زیر بار هدف پرچم اعلان پوش را جایگزین می‌کند و `OK` می‌گیرد؟ این نوشتن تنها فیلد تنظیم اعلان است. نرخ وقوعش از خواندن کمتر است.

## 4. Description

واحد کار یک `UpdateNotificationSettings` برای همان کاربر است. هر تکرار پرچم را بین true و false عوض می‌کند. پاسخ موفق خالی است. کش ناهمگام با مقدار تازه پر می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است.
- PostgreSQL Primary، PostgreSQL Replica و Redis پاسخ می‌دهند.
- کاربر مجازی از ورود موبایل ساخته شده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر یک نشست موبایل ساخته می‌شود.
2. اجرای بار: همان کاربر `UpdateNotificationSettings` را تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/UpdateNotificationSettings` | gRPC | `pushNotificationsEnabled` بولین | `OK` و پاسخ خالی | SOURCE: user_account_external.proto \| version: unversioned \| UpdateNotificationSettings؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §14 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۲۰ | یک ردیف `notification_settings` | ورود موبایل | بله | پیش از پنجره |
| `pushNotificationsEnabled` | یکی در هر RPC | یک‌درمیان true و false | مصنوعی | خیر | داخل تست |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو جایگزینی یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

جایگزینی کامل همین یک فیلد است. پیش‌فرض موجودیت تازه true است. use case از Replica می‌خواند و روی Primary upsert می‌کند. `SET` کش ناهمگام است. Kafka برای اعلان منتشر نمی‌شود.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §18 و §32

### شرط قبولی این تست

جایگزینی ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد جایگزینی‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC تا `OK`. انتظار `SET` کش داخل این زمان نیست. p50، p95، p99، و max | steady state |
| Error rate | جایگزینی‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی Primary و Replica، و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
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
| PostgreSQL Replica | خواندن پیش از نوشتن | داخل اندازه‌گیری |
| PostgreSQL Primary | upsert تنظیم اعلان | داخل اندازه‌گیری |
| Redis | `SET` ناهمگام | داخل اندازه‌گیری اشباع — خارج از Latency |
| Kafka | برای اعلان رویداد نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `notification_settings` | می‌ماند | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
