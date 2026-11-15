# پایداری تغییر نام نمایشی

## 1. Scenario ID

`PT.UAC.PRF.LOAD.005`

## 2. Scenario Name

پایداری تغییر نام نمایشی زیر بار هدف

## 3. Business Objective

آیا کاربر زیر بار هدف نام نمایشی خودش را عوض می‌کند و `OK` می‌گیرد؟ این نوشتن ردیف پروفایل، پاک شدن کش، و رویداد `UserProfileUpdated` را راه می‌اندازد. کندی یا خطای آن همان تنظیم نام را برای کاربر خراب می‌کند.

## 4. Description

بازیگر کلاینت واردشده است. واحد کار یک `UpdateDisplayName` برای همان کاربر است. هر تکرار نام تازهٔ داخل بازهٔ ۲ تا ۶۴ نویسه می‌فرستد. اولین فراخوان ردیف را می‌سازد و بعدی‌ها همان ردیف را جایگزین می‌کنند. پاسخ موفق خالی است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است.
- PostgreSQL Primary، PostgreSQL Replica و Redis پاسخ می‌دهند.
- کاربر مجازی از ورود موبایل ساخته شده و سناریوی دیگری همان ردیف را در این پنجره نمی‌نویسد.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر یک نشست موبایل ساخته می‌شود.
2. اجرای بار: همان کاربر `UpdateDisplayName` را با نام تازه تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/UpdateDisplayName` | gRPC | `displayName` پس از sanitize بین ۲ و ۶۴ نویسه | `OK` و پاسخ خالی | SOURCE: user_account_external.proto \| version: unversioned \| UpdateDisplayName؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §14 و §31.1 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۲۰ | یک ردیف `user_profiles` که جایگزین می‌شود | ورود موبایل | بله | پیش از پنجره |
| `displayName` | یکی در هر RPC | ASCII داخل ۲ تا ۶۴ نویسه، تازه در هر تکرار | مصنوعی | بله | داخل تست |

هر کاربر در طول steady حلقه می‌زند. تعداد تکرار ثابت نیست. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو تغییر نام یک کاربر. هر نام تازه است. خارج از Latency. منبع: D-106 |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

نام بعد از sanitize باید ۲ تا ۶۴ نویسه باشد. وگرنه `InvalidArgument` است. use case از Replica می‌خواند و روی Primary با upsert همهٔ ستون‌های پروفایل را می‌نویسد. پاسخ `OK` خالی است. پاک کردن `account:profile:<userId>` و انتشار `UserProfileUpdated` روی `user-account-settings-updated` بعد از پاسخ، در goroutine جدا، انجام می‌شود و شکست‌شان وضعیت RPC را عوض نمی‌کند. هویت نامعتبر `Unauthenticated` است.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §11 و §14 و §19 و §31.1

### شرط قبولی این تست

تغییر نام ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. دیده شدن نام در یک خواندن بعدی شرط این سناریو نیست، چون پاسخ نوشتن خالی است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تغییر نام‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC تا `OK`. انتظار کش و Kafka داخل این زمان نیست. p50، p95، p99، و max | steady state |
| Error rate | تغییرهای ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی Primary و Replica، و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 و replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: not applicable — پاسخ خالی است و نام ذخیره‌شده از همین RPC دیده نمی‌شود

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن ردیف پیش از نوشتن | داخل اندازه‌گیری |
| PostgreSQL Primary | upsert پروفایل | داخل اندازه‌گیری |
| Redis | `DEL` ناهمگام کلید پروفایل | داخل اندازه‌گیری اشباع — شکستش `OK` را ناموفق نمی‌کند و انتظارش داخل Latency نیست |
| Kafka | `UserProfileUpdated` ناهمگام | حاضر و خارج از نتیجه‌گیری — شکست انتشار `OK` را ناموفق نمی‌کند |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_profiles` | می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- نام هر تکرار از ایندکس کاربر و شمارهٔ تکرار ساخته می‌شود و داخل بازهٔ دامنه می‌ماند.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
