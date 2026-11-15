# رقابت همزمان روی حریم خصوصی

## 1. Scenario ID

`PT.UAC.PRV.STRESS.001`

## 2. Scenario Name

چند جایگزینی همزمان حریم خصوصی یک کاربر

## 3. Business Objective

وقتی چند `UpdatePrivacySettings` همزمان ردیف حریم یک کاربر را جایگزین می‌کنند، آیا همه `OK` می‌گیرند؟ سؤال upsert یک ردیف `privacy_settings` زیر همزمانی است. مجموعه‌ای که آخر می‌ماند از پاسخ خالی دیده نمی‌شود.

## 4. Description

هر موج چند جایگزینی کامل همزمان برای یک کاربر است. `lastSeenVisibility` اعضای موج با هم فرق دارد. کاربر بین موج‌ها عوض می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است.
- PostgreSQL Primary، PostgreSQL Replica و Redis پاسخ می‌دهند.
- کاربر هر موج از ورود موبایل ساخته شده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر موج یک نشست موبایل ساخته می‌شود.
2. اجرای بار: اعضای موج همزمان `UpdatePrivacySettings` همان کاربر را می‌زنند.
3. مشاهده: وضعیت هر RPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | چند فراخوان از gateway | `user_account.external.UserAccountExternalService/UpdatePrivacySettings` | gRPC | همزمان روی یک `user_id`، هر هفت فیلد معتبر | `OK` و پاسخ خالی | SOURCE: user_account_external.proto \| version: unversioned \| UpdatePrivacySettings؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §17 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | یکی در هر موج | ۲۰ موج | ورود موبایل | خیر | پیش از پنجره |
| `lastSeenVisibility` | یکی برای هر عضو موج | چرخش سه مقدار مجاز، متمایز تا جایی که عرض موج اجازه می‌دهد | مصنوعی | خیر | داخل تست |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | موج همزمان — درخواست‌های یک موج با هم شروع می‌شوند. این مدل closed یا open نیست. منبع: D-106 |
| Virtual users / concurrency | ۱۰ همزمان در هر موج |
| Arrival rate | not applicable — موج با نرخ ساخته نمی‌شود و درخواست‌های همان موج همزمان‌اند |
| Ramp-up | بدون پله. هر ۱۰ درخواست یک موج در یک لحظه شروع می‌شوند |
| Steady state | ۲۰ موج. موج بعدی ۲ ثانیه پس از تمام شدن موج قبل شروع می‌شود |
| Ramp-down | not applicable — سؤال این سناریو برگشت بار سرویس بعد از موج نیست |
| Think time | not applicable — داخل موج فاصلهٔ عمدی نیست |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر نرخ خطای یک موج، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد موج بعدی شروع نمی‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

کلید اصلی `user_id` است. upsert ردیف تازه نمی‌سازد. پاسخ موفق خالی است. `SET` کش ناهمگام است. Kafka برای این نوشتن نیست.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §14 و §17 و §18

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد پاسخ‌های موفق در ثانیه | steady state |
| Latency | زمان یک RPC، شامل اثر همزمانی روی همان ردیف، بدون فاصلهٔ بین موج‌ها. p50، p95، p99، و max | steady state |
| Error rate | درخواست‌های ناموفق تقسیم بر درخواست‌های موج‌ها | steady state |
| Saturation | نشست client backend روی Primary و Replica، و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 1 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 2000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 4000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 و replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: not applicable — پاسخ خالی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن پیش از upsert | داخل اندازه‌گیری |
| PostgreSQL Primary | upsert همزمان یک ردیف | داخل اندازه‌گیری |
| Redis | `SET` ناهمگام | داخل اندازه‌گیری اشباع — خارج از Latency |
| Kafka | برای حریم رویداد نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `privacy_settings` | می‌ماند | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- اعضای موج از یک نشست همان کاربر می‌روند.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
