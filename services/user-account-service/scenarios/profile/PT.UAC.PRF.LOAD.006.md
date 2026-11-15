# پایداری تغییر بیو

## 1. Scenario ID

`PT.UAC.PRF.LOAD.006`

## 2. Scenario Name

پایداری تغییر بیو زیر بار هدف

## 3. Business Objective

آیا کاربر زیر بار هدف بیو را عوض می‌کند و `OK` می‌گیرد؟ بیو همان ردیف پروفایل را می‌نویسد، کش را پاک می‌کند و همان رویداد نام را منتشر می‌کند، ولی قاعدهٔ طولش جداست و رشتهٔ خالی بیو را پاک می‌کند. این سناریو مسیر غیرخالی را می‌سنجد.

## 4. Description

واحد کار یک `UpdateBio` برای همان کاربر است. هر تکرار بیوی تازه و غیرخالی، کوتاه‌تر از ۳۰۰ نویسه، می‌فرستد. پاسخ موفق خالی است. پاک کردن بیو با رشتهٔ خالی همان RPC است و سؤال عملکردی جدا ندارد.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است.
- PostgreSQL Primary، PostgreSQL Replica و Redis پاسخ می‌دهند.
- کاربر مجازی از ورود موبایل ساخته شده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر یک نشست موبایل ساخته می‌شود.
2. اجرای بار: همان کاربر `UpdateBio` را با بیوی تازه تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/UpdateBio` | gRPC | `bio` غیرخالی و حداکثر ۳۰۰ نویسه پس از sanitize | `OK` و پاسخ خالی | SOURCE: user_account_external.proto \| version: unversioned \| UpdateBio؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §14 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۲۰ | یک ردیف که جایگزین می‌شود | ورود موبایل | بله | پیش از پنجره |
| `bio` | یکی در هر RPC | ASCII غیرخالی، کمتر از ۳۰۰ نویسه، تازه در هر تکرار | مصنوعی | بله | داخل تست |

طول ۳۰۰ نویسه سقف دامنه است، نه مخلوط بار این سناریو. منبع شکل حلقه: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو تغییر بیو یک کاربر. هر بیو تازه است. خارج از Latency. منبع: D-106 |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

بیو بعد از sanitize حداکثر ۳۰۰ نویسه است و خالی مجاز است. خالی یعنی پاک شدن بیو. use case از Replica می‌خواند و کل ستون‌های پروفایل را روی Primary جایگزین می‌کند. `DEL` کش و `UserProfileUpdated` ناهمگام‌اند و پاسخ را ناموفق نمی‌کنند. خطای دامنه `InvalidArgument` است.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §18 و §19

### شرط قبولی این تست

تغییر بیو ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. خواندن بیوی ذخیره‌شده شرط این سناریو نیست.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد تغییر بیوهای موفق در ثانیه | steady state |
| Latency | زمان همان RPC تا `OK`، بدون انتظار کش و Kafka. p50، p95، p99، و max | steady state |
| Error rate | تغییرهای ناموفق تقسیم بر تلاش‌ها | steady state |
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
| PostgreSQL Replica | خواندن ردیف پیش از نوشتن | داخل اندازه‌گیری |
| PostgreSQL Primary | upsert پروفایل | داخل اندازه‌گیری |
| Redis | `DEL` ناهمگام کلید پروفایل | داخل اندازه‌گیری اشباع — شکستش `OK` را ناموفق نمی‌کند و انتظارش داخل Latency نیست |
| Kafka | `UserProfileUpdated` ناهمگام | حاضر و خارج از نتیجه‌گیری |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_profiles` | می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- رقابت همزمان نام و بیو روی یک ردیف سؤال `PT.UAC.PRF.STRESS.001` نیست. آن سناریو فقط نام را همزمان می‌کند. اثر خطای Replica روی ستون‌های دیگر در کارهای موکول مانده است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
