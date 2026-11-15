# پایداری خواندن پروفایل خود

## 1. Scenario ID

`PT.UAC.PRF.LOAD.001`

## 2. Scenario Name

پایداری خواندن پروفایل خود زیر بار هدف

## 3. Business Objective

آیا کاربر واردشده زیر بار هدف پروفایل خودش را، بعد از آنکه نام و بیو ذخیره شده، با همان مقدار می‌خواند؟ این خواندن مسیر باز کردن حساب خود است. اگر کش یا Replica کند شود یا پاسخ خالیِ مسیر soft-fail به‌جای مقدار ذخیره‌شده برگردد، کاربر نام و بیو خودش را نمی‌بیند.

## 4. Description

بازیگر کلاینت واردشده است و از gateway به `GetUserProfile` می‌رسد. واحد کار یک RPC برای همان کاربر است. ردیف پروفایل پیش از پنجره با `UpdateBio` و سپس `UpdateDisplayName` ساخته می‌شود. در پنجره فقط خواندن تکرار می‌شود. نام، بیو، و username خالی باید همان مقدار آماده‌سازی بمانند. `birthDate` شرط این سناریو نیست. `Q.UAC.003`

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است و user-auth آن را UUIDv7 با حروف کوچک می‌سازد.
- PostgreSQL Replica و Redis پاسخ می‌دهند.
- برای هر کاربر، بیو و نام نمایشی پیش از پنجره ذخیره شده و `GetUserProfile` دو بار پیاپی همان مقدار را نشان داده است.
- کاربر مجازی ردیف پروفایل دیگری در این پنجره ندارد و سناریوی دیگری همان ردیف را نمی‌نویسد.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر یک نشست موبایل ساخته می‌شود. اول بیو نوشته می‌شود و تا دیده شدن همان بیو صبر می‌شود، بعد نام نمایشی نوشته می‌شود و تا دیده شدن نام و بیو با هم صبر می‌شود.
2. اجرای بار: همان کاربر `GetUserProfile` را تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است و `displayName` و `bio` برابر مقدار آماده‌سازی‌اند. `username` خالی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/GetUserProfile` | gRPC | بدنه خالی، هویت از `x-user-id` | `OK`، نام و بیو برابر دادهٔ آماده، username خالی | SOURCE: user_account_external.proto \| version: unversioned \| GetUserProfile؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۲۰ | یک ردیف `user_profiles` | ورود موبایل | بله | پیش از پنجره |
| `displayName` | یکی برای هر کاربر | ۲ تا ۶۴ نویسهٔ ASCII پس از sanitize | مصنوعی، ثابت در پنجره | بله | پیش از پنجره |
| `bio` | یکی برای هر کاربر | تا ۳۰۰ نویسه، در این اجرا کوتاه و غیرخالی | مصنوعی، ثابت در پنجره | بله | پیش از پنجره |
| `username` | — | خالی، چون RPC نوشتن username نیست | پیش‌فرض ستون | خیر | پیش از پنجره |

هر کاربر در طول steady حلقه می‌زند. تعداد تکرار ثابت نیست. منبع: D-106

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §17

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو کار یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

`GetUserProfile` پروفایل خودِ فراخوان را برمی‌گرداند. ردیف پیدا شده در Redis با کلید `account:profile:<userId>` کش می‌شود. نبود ردیف یا خطای repository پاسخ `OK` با پروفایل خالی می‌دهد و آن حالت کش نمی‌شود. username از این API نوشته نمی‌شود. birthDate اگر نباشد رشتهٔ خالی است. پاسخ موفق فیلدهای `displayName`، `username`، `bio` و `birthDate` است.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §18

### شرط قبولی این تست

خواندن ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، اتصال قطع شود، نام یا بیو با دادهٔ آماده یکی نباشد، یا `username` پر باشد. پاسخ خالیِ soft-fail در این سناریو ناموفق است، چون ردیف از قبل ساخته شده است. `birthDate` شرط نیست. `Q.UAC.003`

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خواندن‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، شامل خواندن کش و در نبود کلید خواندن Replica، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | خواندن‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Replica و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: `displayName` و `bio` برابر مقدار آماده‌سازی، و `username` خالی

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| Redis | خواندن `account:profile:<userId>` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن در نبود کش | داخل اندازه‌گیری |
| PostgreSQL Primary | در این خواندن نوشته نمی‌شود | حذف شده |
| Kafka | در این خواندن نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_profiles` | RPC حذف در این سرویس نیست. اجرای بعدی با `PHONE_BASE` تازه کاربر جدید می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- نوشتن نام و بیو در آماده‌سازی خارج از پنجره است و در `wire_calls` پنجره شمرده نمی‌شود.
- ترتیب نوشتن بیو، انتظار برای دیده شدن بیو، سپس نام است تا خواندن Replica پیش از `UpdateDisplayName` بیو را خالی برنگرداند.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
