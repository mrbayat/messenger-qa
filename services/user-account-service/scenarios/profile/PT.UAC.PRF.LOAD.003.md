# پنهان شدن بیو وقتی هدف مسدود کرده

## 1. Scenario ID

`PT.UAC.PRF.LOAD.003`

## 2. Scenario Name

پایداری خواندن پروفایل وقتی هدف، خواننده را مسدود کرده است

## 3. Business Objective

آیا زیر بار هدف، پروفایل کاربری که خواننده را مسدود کرده نام را نشان می‌دهد و بیو را خالی برمی‌گرداند؟ این شاخهٔ همان `GetUserProfileById` است. اگر بررسی مسدودیت از مسیر داغ حذف شود یا کند شود، یا بیوِ ذخیره‌شده لو برود.

## 4. Description

هر خواننده یک هدف جدا دارد. هدف پیش از پنجره نام و بیوی غیرخالی دارد و سپس خواننده را مسدود می‌کند. واحد کار یک `GetUserProfileById` است. موفقیت یعنی نام همان نام آماده است و بیو در پاسخ خالی است. ردیف دیتابیس و نسخهٔ کش‌شدهٔ پروفایل بیو را هنوز دارند. فقط کپی پاسخ پاک می‌شود.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است و user-auth آن را UUIDv7 با حروف کوچک می‌سازد.
- PostgreSQL Replica و Redis پاسخ می‌دهند.
- پروفایل هدف پیش از مسدودسازی از نشست خواننده با بیوی غیرخالی دیده شده است.
- هدف با `BlockedUserService/BlockUser` خواننده را مسدود کرده و بعد از آن `GetUserProfileById` دو بار پیاپی بیوی خالی و نام درست را نشان داده است.
- نویسندهٔ کلید `block:user:*` در محصول این سرویس نیست. این اجرا همان کلید را در آماده‌سازی، از gateway سرویس مسدودسازی، می‌سازد.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: دو نشست ساخته می‌شود، پروفایل هدف نوشته می‌شود، خواننده بیو را می‌بیند، هدف خواننده را مسدود می‌کند، و خواننده تا خالی شدن بیو در پاسخ صبر می‌کند.
2. اجرای بار: خواننده `GetUserProfileById` را تکرار می‌کند.
3. مشاهده: وضعیت `OK` است، `displayName` برابر نام آماده است، `bio` خالی است، و `username` خالی است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/GetUserProfileById` | gRPC | `targetUserId` هدفِ مسدودکننده | `OK`، نام پر، بیو خالی | SOURCE: user_account_external.proto \| version: unversioned \| GetUserProfileById؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 و §31.2 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| خواننده و هدف | ۲۰ جفت | یک رابطهٔ مسدود از هدف به خواننده | ورود موبایل و `BlockUser` | بله | پیش از پنجره |
| `displayName` | یکی برای هر هدف | ۲ تا ۶۴ نویسه | مصنوعی | بله | پیش از پنجره |
| `bio` ذخیره‌شده | یکی برای هر هدف | غیرخالی | مصنوعی | بله | پیش از پنجره، در پاسخ دیده نمی‌شود |

جمع ورود موبایل ۴۰ است. منبع جمعیت مجازی: D-106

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

اگر فهرست مسدود هدف شامل خواننده باشد، بیو فقط در پاسخ خالی می‌شود. دیتابیس و کش پروفایل تغییر نمی‌کنند. `GetDisplayName` این بررسی را ندارد و سناریوی دیگری است. خطای Redis در `SISMEMBER` بیو را پنهان نمی‌کند.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §4 و §18 و §31.2

### شرط قبولی این تست

خواندن ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، اتصال قطع شود، نام با مقدار آماده فرق کند، بیو در پاسخ غیرخالی باشد، یا `username` پر باشد. `birthDate` شرط نیست. `Q.UAC.003`

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خواندن‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، شامل کش پروفایل و `SISMEMBER`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | خواندن‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Replica و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: نام هدف هست، بیو در پاسخ خالی است، و `username` خالی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس حساب و ساخت `x-user-id` | داخل اندازه‌گیری |
| Redis | کش پروفایل و `SISMEMBER` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن پروفایل در نبود کش | داخل اندازه‌گیری |
| user-blocked-service | ساخت رابطه فقط در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |
| PostgreSQL Primary | در این خواندن نوشته نمی‌شود | حذف شده |
| Kafka | در این خواندن نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف پروفایل و رابطهٔ مسدود | می‌مانند. اجرای بعدی جفت تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- `BlockUser` با Bearer هدف زده می‌شود و `blockedId` شناسهٔ خواننده است. این فراخوانی خارج از پنجره است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
