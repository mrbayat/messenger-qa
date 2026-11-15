# رقابت همزمان روی نام نمایشی

## 1. Scenario ID

`PT.UAC.PRF.STRESS.001`

## 2. Scenario Name

چند تغییر نام همزمان برای یک کاربر

## 3. Business Objective

وقتی چند `UpdateDisplayName` همزمان نام یک کاربر را عوض می‌کنند، آیا همه `OK` می‌گیرند؟ سؤال این سناریو گذردهی حالت عادی نیست. سؤال upsert یک ردیف `user_profiles` زیر همزمانی است. نامی که آخر می‌ماند از پاسخ خالی دیده نمی‌شود.

## 4. Description

هر موج چند `UpdateDisplayName` همزمان برای یک کاربر است. نام هر عضو موج با بقیه فرق دارد و داخل ۲ تا ۶۴ نویسه است. کاربر بین موج‌ها عوض می‌شود. محصول برای هر کاربر یک ردیف نگه می‌دارد.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است.
- PostgreSQL Primary، PostgreSQL Replica و Redis پاسخ می‌دهند.
- کاربر هر موج از ورود موبایل ساخته شده و سناریوی دیگری همان ردیف را نمی‌نویسد.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر موج یک نشست موبایل ساخته می‌شود.
2. اجرای بار: اعضای یک موج همزمان `UpdateDisplayName` همان کاربر را با نام‌های متمایز می‌زنند. موج بعدی کاربر بعدی است.
3. مشاهده: وضعیت هر RPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | چند فراخوان از gateway | `user_account.external.UserAccountExternalService/UpdateDisplayName` | gRPC | همزمان روی یک `user_id` | `OK` و پاسخ خالی | SOURCE: user_account_external.proto \| version: unversioned \| UpdateDisplayName؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §17 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | یکی در هر موج | ۲۰ موج | ورود موبایل | خیر — کل موج یک کاربر را می‌زند | پیش از پنجره |
| `displayName` | یکی برای هر عضو موج | متمایز داخل موج، ۲ تا ۶۴ نویسه | مصنوعی | بله | داخل تست |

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

کلید اصلی `user_id` است و upsert همهٔ ستون‌های پروفایل را جایگزین می‌کند. همزمانی چند ذخیره برای یک کاربر ردیف تازه نمی‌سازد. پاسخ موفق خالی است. شکست ذخیره `Internal` است. `DEL` و Kafka ناهمگام‌اند.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §14 و §17 و §33

### شرط قبولی این تست

درخواست ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. تشخیص نام باقی‌مانده در ردیف شرط قبولی نیست.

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

- صحت زیر بار: not applicable — همهٔ پاسخ‌های `OK` همان شرط قبولی‌اند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن پیش از هر upsert | داخل اندازه‌گیری |
| PostgreSQL Primary | upsert همزمان روی یک کلید اصلی | داخل اندازه‌گیری |
| Redis | `DEL` ناهمگام | داخل اندازه‌گیری اشباع — خارج از Latency پاسخ |
| Kafka | انتشار ناهمگام | حاضر و خارج از نتیجه‌گیری |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_profiles` | می‌ماند. موج بعدی کاربر تازه دارد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- اعضای موج از یک نشست همان کاربر می‌روند، چون هویت مالک ردیف یکی است و نام‌ها فرق دارند.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
