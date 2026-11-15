# پایداری خواندن پروفایل کاربر دیگر

## 1. Scenario ID

`PT.UAC.PRF.LOAD.002`

## 2. Scenario Name

پایداری خواندن پروفایل کاربر دیگر زیر بار هدف

## 3. Business Objective

آیا دیدن پروفایل یک کاربر دیگر، شامل بررسی مسدود بودن، زیر بار هدف نام و بیو همان کاربر را برمی‌گرداند؟ این مسیر باز کردن پروفایل طرف گفتگو است. کندی آن، یا خالی شدن بیو وقتی مسدودی در کار نیست، همان صفحه را خراب می‌کند.

## 4. Description

هر کاربر مجازی یک هدف جدا دارد. هدف پیش از پنجره نام و بیو دارد و خواننده را مسدود نکرده است. واحد کار یک `GetUserProfileById` با `targetUserId` همان هدف است. هدف و خواننده یکی نیستند. در پنجره مقدار پروفایل ثابت است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است و user-auth آن را UUIDv7 با حروف کوچک می‌سازد.
- PostgreSQL Replica و Redis پاسخ می‌دهند.
- `targetUserId` همان `userId` هدف و UUIDv7 است. با شناسهٔ خواننده برابر نیست.
- بیو و نام هدف پیش از پنجره ذخیره شده و `GetUserProfileById` از نشست خواننده دو بار پیاپی همان مقدار را نشان داده است.
- کلید مسدودیت هدف برای این خواننده ساخته نمی‌شود.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر خواننده و هر هدف یک نشست موبایل ساخته می‌شود. پروفایل هدف نوشته می‌شود. خواننده تا دیدن همان نام و بیو صبر می‌کند.
2. اجرای بار: خواننده `GetUserProfileById` همان هدف را تکرار می‌کند.
3. مشاهده: وضعیت `OK` است، نام و بیو برابر آماده‌سازی‌اند، و `username` خالی است. `birthDate` شرط نیست. `Q.UAC.003`

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/GetUserProfileById` | gRPC | `targetUserId` برابر UUIDv7 هدف | `OK` و بیو پنهان نشده | SOURCE: user_account_external.proto \| version: unversioned \| GetUserProfileById؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §31.2 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| خواننده | ۲۰ | یک نشست | ورود موبایل | بله | پیش از پنجره |
| هدف | ۲۰ | یک ردیف پروفایل برای هر خواننده | ورود موبایل، جدا از خواننده | بله | پیش از پنجره |
| `displayName` و `bio` | یکی برای هر هدف | داخل قاعدهٔ دامنه، ثابت در پنجره | مصنوعی | بله، برای هدف | پیش از پنجره |

جمع ورود موبایل ۴۰ است. `PHONE_BASE` باید برای اجرای بعدی حداقل همین تعداد جلو برود. منبع جمعیت مجازی: D-106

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

`targetUserId` باید UUIDv7 باشد و پس از canonicalize با شناسهٔ فراخوان یکی نباشد. وگرنه `InvalidArgument` است. پروفایل هدف از کش یا Replica خوانده می‌شود. سپس `SISMEMBER block:user:<target> <requester>` زده می‌شود. اگر هدف خواننده را مسدود کرده باشد فقط بیو در پاسخ خالی می‌شود و کش و دیتابیس عوض نمی‌شوند. خطای Redis در این بررسی مثل مسدود نبودن است. این سناریو آن شاخه را نمی‌سازد.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §18 و §31.2

### شرط قبولی این تست

خواندن ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، اتصال قطع شود، نام یا بیو با مقدار آماده فرق کند، یا `username` پر باشد. `InvalidArgument` ناموفق است. `birthDate` شرط نیست. `Q.UAC.003`

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خواندن‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، شامل کش پروفایل، در نبود کلید Replica، و `SISMEMBER`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | خواندن‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Replica و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: نام و بیو هدف دیده می‌شود، بیو پاک نشده است، و `username` خالی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| Redis | کش پروفایل و `SISMEMBER` روی `block:user:<target>` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن پروفایل در نبود کش | داخل اندازه‌گیری |
| user-blocked-service | در این سناریو رابطه نمی‌سازد | حذف شده |
| PostgreSQL Primary | در این خواندن نوشته نمی‌شود | حذف شده |
| Kafka | در این خواندن نیست | حذف شده |
| user-auth-service | فقط ساخت دو نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف پروفایل هدف | می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- خواننده هدف خودش نیست. مقایسهٔ شناسه exact است و هر دو شناسه از claim کوچک‌شدهٔ UUIDv7 می‌آیند.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
